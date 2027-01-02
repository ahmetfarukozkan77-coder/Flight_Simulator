// Nehirler: USGS kıyı çizgileriyle su maskesi, gökyüzü ve şehir yansıması, güneş parıltısı
import { CanvasTexture, DataTexture, HalfFloatType, LinearFilter, Matrix4, RGFormat, RedFormat, Uniform, UnsignedByteType, Vector3, Vector4 } from 'three';
import { Effect, EffectAttribute } from 'postprocessing';
import { curvGLSL, llToWorld, worldToLL } from './geo.js';
import { strips } from './airport.js';
import { IS_PIT, US, inUS } from './region.js';
import { NHD, get, polys } from './yer.js';
import { drip, yer } from './ground.js';
export const MASK = IS_PIT ? { x: -8000, z: -7000, s: 64000, n: 4096 } : { x: 0, z: 0, s: 96000, n: 4096 };
const Qy = (l, w) => NHD + l + '/query?' + new URLSearchParams({ where: w, geometry: '-80.45,40.12,-79.5,40.75', geometryType: 'esriGeometryEnvelope', inSR: 4326, outSR: 4326, spatialRel: 'esriSpatialRelIntersects', outFields: 'areasqkm', maxAllowableOffset: .00004, geometryPrecision: 5, f: 'geojson' });
async function shapes() {
  const L = await Promise.all([get(Qy(9, 'ftype=460 AND areasqkm>0.15')), get(Qy(12, 'areasqkm>0.08'))]);
  return polys(L);
}
export async function waterMask(aniso) {
  const P = await shapes(), c = document.createElement('canvas'); c.width = c.height = MASK.n; const g = c.getContext('2d'), k = MASK.n / MASK.s, v = new Vector3(); g.fillStyle = '#000'; g.fillRect(0, 0, MASK.n, MASK.n); g.fillStyle = '#fff';
  for (const pol of P) { g.beginPath(); for (const r of pol) { r.forEach(([lo, la], i) => { llToWorld(la, lo, 217, v); const x = (v.x - MASK.x) * k + MASK.n / 2, y = (v.z - MASK.z) * k + MASK.n / 2; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); } g.fill('evenodd'); }
  { const m = document.createElement('canvas'); m.width = m.height = 2048; const x = m.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 2048, 2048); const d = x.getImageData(0, 0, 2048, 2048).data, q = MASK.cpu = new Uint8Array(2048 * 2048); for (let i = 0; i < q.length; i++) q[i] = d[i * 4]; }
  const t = new CanvasTexture(c); t.flipY = false; t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; t.anisotropy = Math.min(4, aniso); t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; }; return t;
}
// Pittsburgh dışı: maske arka planda hazırlanır, burada yalnızca ekran kartına gönderilir (hesap: yer.js)
const LV = 512, lin = (t) => { t.minFilter = t.magFilter = LinearFilter; return t; };
export async function waterAround(cx, cz, aniso) {
  const l = worldToLL({ x: cx, y: 0, z: cz }), R = strips.filter((s) => Math.hypot(s.A.x - cx, s.A.z - cz) <= 96000).map((s) => ({ A: { x: s.A.x, z: s.A.z }, B: { x: s.B.x, z: s.B.z }, dir: { x: s.dir.x, z: s.dir.z }, W: s.W })), m = await yer('around', { cx, cz, us: inUS(l.lat, l.lon), strips: R }), { S, cpu, lev } = m;
  const t = lin(new DataTexture(m.mask, m.n, m.n, RedFormat, UnsignedByteType)), L = lin(new DataTexture(m.hf, LV, LV, RedFormat, HalfFloatType)); t.anisotropy = Math.min(4, aniso); await drip(t, 'RED', 'UNSIGNED_BYTE', m.n); await drip(L, 'RED', 'HALF_FLOAT', LV); t.image.data = null;   // bellekte 16 MB kopya kalmaz
  return { t, L, a: 0, use: () => Object.assign(MASK, { x: cx, z: cz, s: S, a: 0, cpu, lev, lk: m.lk }), c: new Vector3(cx, cz, S), sea: m.sea, polys: m.polys, lakes: m.lakes, cpu, lev };
}
export async function waterFar(cx, cz) { const m = await yer('far', { cx, cz, us: US }), t = lin(new DataTexture(m.o, m.N, m.N, RGFormat, HalfFloatType)); await drip(t, 'RG', 'HALF_FLOAT', m.N * 2); return { t, c: new Vector3(cx, cz, m.S) }; }
export function inWater(x, z, msl) { if (!MASK.cpu || (IS_PIT && msl > 229)) return false; const c = Math.cos(MASK.a || 0), s = Math.sin(MASK.a || 0), dx = (x - MASK.x) / MASK.s, dz = (z - MASK.z) / MASK.s, u = Math.floor((dx * c + dz * s + .5) * 2048), v = Math.floor((dz * c - dx * s + .5) * 2048); return u >= 0 && v >= 0 && u < 2048 && v < 2048 && MASK.cpu[v * 2048 + u] > 200 && (IS_PIT || msl < MASK.lev[(v >> 2) * LV + (u >> 2)] + (MASK.lk ? 16 : 9)); }
// Uzaktaki karoların su yüzeyi onlarca metre dalgalı olabildiği için düzey payı uzaklıkla büyür (en çok 60 m)
export const waterGLSL = !IS_PIT ? `uniform sampler2D uMask,uLT,uFM; uniform float uHas,uHF,uTol; uniform vec3 uMC,uFC; uniform vec4 uMA; ${curvGLSL}
vec2 waterML(vec2 xz){ vec2 q0=(xz-uMC.xy)/uMC.z; vec2 q=vec2(q0.x*uMA.x+q0.y*uMA.y,q0.y*uMA.x-q0.x*uMA.y)+.5,e=min(q,1.-q); float k=uHas>.5?smoothstep(0.,.05,min(e.x,e.y)):0.; vec2 n=k>0.?vec2(smoothstep(.4,.62,texture2D(uMask,q).r),texture2D(uLT,q).r):vec2(0.); if(k>=1.||uHF<.5) return vec2(n.x*k,n.y); vec2 f0=(xz-uFC.xy)/uFC.z; vec2 f=vec2(f0.x*uMA.z+f0.y*uMA.w,f0.y*uMA.z-f0.x*uMA.w)+.5; if(f.x<0.||f.y<0.||f.x>1.||f.y>1.) return vec2(n.x*k,n.y); vec2 m=texture2D(uFM,f).rg; m.x=smoothstep(.4,.62,m.x); return k>0.?mix(m,n,k):m; }
float waterAt(vec3 p){ if(uHas<.5) return 0.; vec2 m=waterML(p.xz); if(m.x<=0.) return 0.; float dd=distance(p,uCam); float sea=1.-step(.5,abs(m.y)); float t=mix(uTol,6.,sea)+min(max(dd-1500.,0.)*mix(.004,.009,sea),mix(56.,260.,sea)); return m.x*(1.-smoothstep(m.y+t,m.y+t*1.4+2.,mslAt(p))); }
float waterLv(vec2 xz){ return waterML(xz).y; }` : `uniform sampler2D uMask; uniform float uHas;
float waterAt(vec3 p){ if(uHas<.5) return 0.; vec2 q=(p.xz-vec2(${MASK.x.toFixed(1)},${MASK.z.toFixed(1)}))/${MASK.s.toFixed(1)}+.5; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return 0.; float ms=p.y+dot(p.xz,p.xz)/12742000.; return smoothstep(.4,.62,texture2D(uMask,q).r)*(1.-smoothstep(225.,227.5,ms)); }
${curvGLSL}
float waterLv(vec2 xz){ return 217.; }`;
export const maskU = () => IS_PIT ? [] : [['uLT', new Uniform(null)], ['uMC', new Uniform(new Vector3(0, 0, 1))], ['uFM', new Uniform(null)], ['uFC', new Uniform(new Vector3(0, 0, 1))], ['uHF', new Uniform(0)], ['uTol', new Uniform(4)], ['uMA', new Uniform(new Vector4(1, 0, 1, 0))]];
export class WaterEffect extends Effect {
  constructor(head, depth, uniforms) {
    super('Water', `${head} uniform vec3 uSH[9]; uniform vec3 uSun,uSunE,uHz; uniform float uT,uWind,uSS; uniform mat4 uPV; ${depth} ${waterGLSL}
float hw(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float nw(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hw(i),hw(i+vec2(1,0)),f.x),mix(hw(i+vec2(0,1)),hw(i+vec2(1,1)),f.x),f.y);}
vec2 gr(vec2 p){const float e=.35;float a=nw(p);return vec2(nw(p+vec2(e,0.))-a,nw(p+vec2(0.,e))-a)/e;}
vec3 skyL(vec3 n){ vec3 r=uSH[0]*.282095+.488603*(uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x)+1.092548*(uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[7]*n.x*n.z)+uSH[6]*.315392*(3.*n.z*n.z-1.)+uSH[8]*.546274*(n.x*n.x-n.y*n.y); return max(r,uSH[0]*.09); }
void mainImage(const in vec4 c,const in vec2 uv,const in float depth,out vec4 o){
 o=c; float vd=rawZ(uv); if(vd>240000.) return; vec3 p=wPos(uv,depth); float w=waterAt(p); if(w<=.004) return;
 vec3 T=p-uCam; float D=length(T);
 // Uzakta karonun eğri yüzeyi yerine bakış çizgisinin gerçek su düzeyini kestiği nokta kullanılır
 float fl=smoothstep(2500.,6000.,D); if(fl>0.){ vec3 dr0=T/D; float K=mslAt(vec3(dr0.x,0.,dr0.z)), B=dr0.y+2.*(uCam.x*dr0.x+uCam.z*dr0.z)*K, C=mslAt(uCam)-waterLv(p.xz), Q=B*B-4.*K*C; if(Q>0.&&B<0.){ float d2=2.*C/(-B+sqrt(Q)); p=uCam+dr0*mix(D,min(d2,D*3.),fl); T=p-uCam; D=length(T); } else if(B<0.){ p=uCam+dr0*mix(D,-B/(2.*K),fl); T=p-uCam; D=length(T); } } vec3 V=-T/D; float fw=D*.0011/max(V.y,.05);
 vec2 g=vec2(0.); float A=.028+.006*uWind; vec2 dr=vec2(.8,.6)*uT;
 g+=gr(p.xz*.55+dr*.9)*A*.9*(1.-smoothstep(.4,2.,fw)); g+=gr(p.zx*.16-dr*.35)*A*.5*(1.-smoothstep(2.,8.,fw)); g+=gr(p.xz*.035+dr*.08)*A*.16*(1.-smoothstep(10.,45.,fw));
 vec3 N=normalize(vec3(-g.x,1.,-g.y)); float nv=max(dot(N,V),.02); vec3 R=reflect(-V,N); R.y=abs(R.y)+.015; R=normalize(R);
 float pt=mix(1.,.72+.5*(nw(p.xz*.0011)*.6+nw(p.xz*.00027+7.)*.4),smoothstep(1.,8.,fw)); float F=.02+.80*pow(1.-nv,5.)*pt; vec3 rf=mix(uHz,skyL(R),smoothstep(.0,.4,R.y))+uSunE*.03*pow(max(dot(R,uSun),0.),10.);
 float rs=1.-smoothstep(14000.,22000.,D); if(uSS>.5&&V.y<.75&&rs>0.){ float s=max(2.,D*.012),t=s; vec3 q; for(int i=0;i<14;i++){ q=p+R*t; vec4 k=uPV*vec4(q,1.); if(k.w<=0.) break; vec2 u2=k.xy/k.w*.5+.5; if(u2.x<0.||u2.x>1.||u2.y<0.||u2.y>1.) break; float z=rawZ(u2),qz=dot(q-uCam,uF); if(z<qz-.4&&qz-z<s*2.5+4.){ vec3 hp=wPos(u2,0.); if(mslAt(hp)>waterLv(p.xz)+1.8&&waterAt(hp)<.5){ vec2 b=smoothstep(vec2(0.),vec2(.08),u2)*smoothstep(vec2(0.),vec2(.08),1.-u2); rf=mix(rf,min(texture2D(inputBuffer,u2).rgb,uSH[0]*4.+vec3(.004)),b.x*b.y*.9*rs); break; } } s*=1.42; t+=s; } }
 vec3 H=normalize(V+uSun); float al=mix(.07,.2,clamp(fw/40.,0.,1.)); al*=al; float nh=max(dot(N,H),0.),dn=nh*nh*(al*al-1.)+1.; float sp=al*al/(3.14159*dn*dn)*(.02+.98*pow(1.-max(dot(V,H),0.),5.))/(4.*max(nv,.12)); vec3 gl=uSunE*min(sp,1.6)*smoothstep(-.01,.05,uSun.y);
 vec3 c0=c.rgb; if(abs(waterLv(p.xz))<.5){ vec2 e=texelSize*3.5; vec3 h1=texture2D(inputBuffer,uv+vec2(e.x,0.)).rgb,h2=texture2D(inputBuffer,uv-vec2(e.x,0.)).rgb,v1=texture2D(inputBuffer,uv+vec2(0.,e.y)).rgb,v2=texture2D(inputBuffer,uv-vec2(0.,e.y)).rgb; c0=max(c0,max(min(h1,h2),min(v1,v2))); }   // açık denizde harita parçalarının ek yerindeki ince koyu çizgiler silinir
 vec3 wb=c0*(1.-F)+rf*F+gl; float wd=smoothstep(11.,28.,uWind)*(1.-smoothstep(2.,9.,fw)); if(wd>0.){ float cr=nw(p.xz*vec2(.11,.035)+dr*.25)*nw(p.zx*.019+dr*.05); float wc=smoothstep(.62-.16*wd,.74,cr)*smoothstep(.35,.7,nw(p.xz*.9+dr)); wb=mix(wb,uSH[0]*.42+uSunE*max(uSun.y,0.)*.22,wc*wd*.75); }
 o=vec4(mix(c.rgb,wb,w),c.a); }`, { attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, uniforms: new Map([...uniforms, ['uSH', new Uniform(Array.from({ length: 9 }, () => new Vector3()))], ['uSun', new Uniform(new Vector3(0, 1, 0))], ['uSunE', new Uniform(new Vector3())], ['uHz', new Uniform(new Vector3())], ['uT', new Uniform(0)], ['uWind', new Uniform(5)], ['uSS', new Uniform(1)], ['uPV', new Uniform(new Matrix4())], ['uMask', new Uniform(null)], ['uHas', new Uniform(0)], ...maskU()]) });
  }
}
