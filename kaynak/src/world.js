// Görüntü: Google 3B karolar veya yedek harita + fiziksel atmosfer + hacimsel bulut
import { AmbientLight, Data3DTexture, HalfFloatType, LinearFilter, LinearMipMapLinearFilter, Matrix4, Mesh, NoColorSpace, NoToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, RedFormat, RepeatWrapping, Scene, TextureLoader, Uniform, Vector2, Vector3, Vector4, WebGLRenderer, MeshBasicMaterial, CanvasTexture, Color, CustomToneMapping, DataTexture, EquirectangularReflectionMapping, FloatType, PMREMGenerator, RGBAFormat, ShaderChunk } from 'three';
import { BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { AerialPerspectiveEffect, PrecomputedTexturesLoader, SkyLightProbe, SunDirectionalLight, getMoonDirectionECEF, getSunDirectionECEF } from '@takram/three-atmosphere';
import { CLOUD_SHAPE_DETAIL_TEXTURE_SIZE, CLOUD_SHAPE_TEXTURE_SIZE, CloudsEffect } from '@takram/three-clouds';
import { DataTextureLoader, STBNLoader, parseUint8Array } from '@takram/three-geospatial';
import { TilesRenderer } from '3d-tiles-renderer';
import { CesiumIonAuthPlugin, GoogleCloudAuthPlugin, TileCompressionPlugin, TileFlatteningPlugin, UnloadTilesPlugin, GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Ahead } from './ahead.js';
import { ecefToWorld, worldToECEF, clamp, lerp, smooth, mslOf, yOfMsl, FT, LAT0, U, llToWorld } from './geo.js';
import { MOB } from './mob.js';
import { AIRPORTS, Airports, GND, apPos, clearMsl, runwayMsl } from './airport.js';
import { CITIES, IS_PIT, NEAR, REGION, US, distLL } from './region.js';
import { WaterEffect, maskU, waterAround, waterFar, waterGLSL, waterMask } from './water.js';
import { FallbackTerrain, mip, sharpMap } from './terrain.js';
import { TaauPass } from './taau.js';
import { Trees } from './trees.js';
import { CloudShade, driftClouds, fadeHigh, setLayers, setupClouds, underDeck } from './clouds.js';

const depthGLSL = `
float vDist(const float dpt){
 #ifdef LOGDEPTH
 return exp2(dpt*log2(uFar+1.))-1.;
 #else
 return (uNear*uFar)/(uFar-dpt*(uFar-uNear));
 #endif
}
// Logaritmik derinliği doğrudan çözer; perspektif derinliğe çevirmek 40 km'de 100 m'lik hata üretiyordu
float rawZ(const vec2 uv){ return exp2(texture2D(depthBuffer,uv).r*log2(uFar+1.))-1.; }
vec3 wPos(const vec2 uv,const float dpt){ vec2 n=((uv+uJ)*2.-1.)*uTan; float d=rawZ(uv); return uCam+uR*(n.x*d)+uUp*(n.y*d)+uF*d; }`;
const uniformsCam = () => [['uNear', new Uniform(1)], ['uFar', new Uniform(1)], ['uTan', new Uniform(new Vector2())], ['uJ', new Uniform(new Vector2())], ['uCam', new Uniform(new Vector3())], ['uR', new Uniform(new Vector3())], ['uUp', new Uniform(new Vector3())], ['uF', new Uniform(new Vector3())]];
const headGLSL = `uniform float uNear,uFar; uniform vec2 uTan,uJ; uniform vec3 uCam,uR,uUp,uF;`;

// AgX üzerine renk ve kontrast. Aynı işlev hem şehre hem uçağa uygulanır.
const LOOK = `vec3 ucLook(vec3 c){ c=clamp(c,0.,1.); float L=dot(c,vec3(.2126,.7152,.0722)); c=clamp(mix(vec3(L),c,1.24),0.,1.); vec3 g=pow(c,vec3(1./2.2)); g=mix(g,g*g*(3.-2.*g),.32); return pow(g,vec3(2.2)); }`;
{ const k = 'tonemapping_pars_fragment', a = 'vec3 CustomToneMapping( vec3 color ) { return color; }'; if (!ShaderChunk[k].includes(a)) console.error('tone mapping'); ShaderChunk[k] = ShaderChunk[k].replace(a, LOOK + ' vec3 CustomToneMapping( vec3 color ) { return ucLook( AgXToneMapping( color ) ); }'); }
// Gölge: 16 yerine 4 örnekle çift doğrusal karşılaştırma. Uçakta 1 doku pikseli 7 mm olduğu için fark görünmez.
{ const k = 'shadowmap_pars_fragment', c = ShaderChunk[k], i = c.indexOf('vec2 f = fract( uv * shadowMapSize + 0.5 );'), j = c.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )'); if (i < 0 || j < i) console.error('shadow'); else ShaderChunk[k] = c.slice(0, i) + `vec2 pq = uv * shadowMapSize - 0.5, f = fract( pq ); uv = ( floor( pq ) + 0.5 ) * texelSize;
			shadow = mix( mix( texture2DCompare( shadowMap, uv, shadowCoord.z ), texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ), f.x ), mix( texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ), texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ), f.x ), f.y );
		` + c.slice(j); }
// Yakın sahne (uçak, kokpit, ışıklar) logaritmik derinlik kullanmaz; böylece ekran kartı örtülen yüzeyleri boyamadan atlar
const nearDone = new WeakSet(), stripLog = (s) => { s.vertexShader = s.vertexShader.replace(/#include <logdepthbuf_\w+>/g, ''); s.fragmentShader = s.fragmentShader.replace(/#include <logdepthbuf_\w+>/g, ''); };
const nearMats = (root) => root.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) if (!nearDone.has(m)) { nearDone.add(m); const f = Object.hasOwn(m, 'onBeforeCompile') ? m.onBeforeCompile : null; m.onBeforeCompile = f ? (s, r) => { f.call(m, s, r); stripLog(s); } : stripLog; m.needsUpdate = true; } });
// Ağaç pikselleri (saydamlık .25-.75) için yüzey yönü derinlikten değil, tacın yuvarlak biçiminden alınır.
// Derinlikten türetilen yön yapraktan yaprağa değiştiği için alçak güneşte ağaçlar göz kırpıyordu.
// Uzak arazide yüzey yönü tek üçgenden değil, çevresindeki geniş alandan alınır. Tek üçgenden alınınca alçak güneşte
// kaba harita parçaları tırtıklı, keskin kenarlı aydınlık ve karanlık yamalar gibi görünüyordu.
const wideNormal = (s) => {
  const a = 'void mainImage(', b = 'viewNormal = normalize(cross(dVPdx, dVPdy));'; if (s.split(a).length !== 2 || s.split(b).length !== 2) { console.error('wide normal'); return s; }
  return s.replace(a, `vec3 wnAt(vec2 u){ float d=reverseLogDepth(readDepthValue(depthBuffer,u),cameraNear,cameraFar); return screenToView(u,d,getViewZ(d),projectionMatrix,inverseProjectionMatrix); }
vec3 wnD(vec3 p,vec2 u,vec2 o,float c){ vec3 a=wnAt(u+o)-p,b=p-wnAt(u-o); float x=1./(a.z*a.z+c),y=1./(b.z*b.z+c); return (a*x+b*y)/(x+y); }
void mainImage(`).replace(b, `viewNormal = normalize(cross(dVPdx, dVPdy)); { float wd=-viewPosition.z, wk=smoothstep(1500.,4000.,wd)*mix(1.,.35,smoothstep(.2,.5,dot(sunDirection,normalize(positionECEF)))); if(wk>0.){ vec2 px=1./resolution; float m=wd*2.*px.y/projectionMatrix[1][1], r=clamp(110./m,2.,16.), c=m*m*r*r*4.; vec3 n=vec3(0.);
    for(int i=0;i<${MOB ? 1 : 2};i++){ float q=r*(i==0?1.:.45); vec2 e=i==0?vec2(1.,0.):vec2(.7071,.7071); n+=normalize(cross(wnD(viewPosition,uv,e*q*px,c),wnD(viewPosition,uv,vec2(-e.y,e.x)*q*px,c))); } viewNormal=normalize(mix(viewNormal,normalize(n),wk)); } }`);
};
const treeLight = (ap) => { const s = ap.getFragmentShader(), a = 'vec3 normalECEF = (worldToECEFMatrix * vec4(worldNormal, 0.0)).xyz;', b = 'outputColor = vec4(radiance, inputColor.a);'; if (!s.includes(a) || !s.includes(b)) { console.error('tree light'); return; } ap.setFragmentShader(wideNormal(s).replace(a, a + ' if(inputColor.a>.1&&inputColor.a<.9){ float tv=clamp((inputColor.a-.25)*4.-1.,-1.,1.); vec3 tu=normalize(positionECEF); vec3 tp=tu-sunDirection*dot(tu,sunDirection)+vec3(1e-5); normalECEF=normalize(sunDirection*tv+normalize(tp)*sqrt(max(0.,1.-tv*tv))); }').replace(b, 'outputColor = vec4(radiance, 1.0);')); };
class LookEffect extends Effect { constructor() { super('Look', `${LOOK} void mainImage(const in vec4 c,const in vec2 uv,out vec4 o){ o=vec4(ucLook(c.rgb),c.a); }`); } }
// Mevsim: albedo üzerinde sonbahar rengi ve kar
const apPts = Object.keys(AIRPORTS).filter((k) => k !== 'KAGC' && k !== 'KPIT').map((k) => { const p = apPos(k); return `m*=smoothstep(550.,850.,distance(q,vec2(${p.x.toFixed(0)}.,${p.z.toFixed(0)}.)));`; }).join('');
class SeasonEffect extends Effect {
  constructor() {
    super('Season', `${headGLSL} uniform float uAut,uSnow,uWet,uNight; ${IS_PIT ? '' : 'uniform vec4 uCt[8]; uniform vec3 uAp[10];'} ${depthGLSL} ${waterGLSL}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec3 lamp(vec2 q,float s,float dn){vec2 i=floor(q/s); float h=h21(i*.731+s*.013); if(h>dn) return vec3(0.); vec2 c2=(i+.3+.4*vec2(h21(i+3.7),h21(i*1.3+9.1)))*s; float r=length(q-c2)/(s*.2); float k=h21(i+21.3); return mix(vec3(1.,.55,.2),vec3(1.,.86,.66),step(.6,k))*(.5+.9*k)*exp(-r*r*1.6);}
float apMask(vec2 q){float m=1.;${IS_PIT ? apPts : 'for(int i=0;i<10;i++) m*=smoothstep(uAp[i].z,uAp[i].z+400.,distance(q,uAp[i].xy));'} return m;}
vec3 city(vec3 p,vec3 n,vec3 a,float g,float L,float d){
 ${IS_PIT ? 'float dt=length(p.xz-vec2(-6000.,-9650.)); float dn=.16+.62*exp(-dt/5200.);' : 'float dn=.03; for(int i=0;i<8;i++) dn+=uCt[i].z*exp(-distance(p.xz,uCt[i].xy)/uCt[i].w); dn=min(dn,.8);'} dn*=mix(.6,1.25,ns(p.xz*.0011)); ${IS_PIT ? 'float ms=p.y+dot(p.xz,p.xz)/12742000.; if(n.y>.45) dn*=smoothstep(221.5,225.,ms); dn*=smoothstep(650.,1000.,length(p.xz))*smoothstep(2300.,2900.,length(p.xz-vec2(-25800.,-15200.)));' : 'if(n.y>.45) dn*=1.-waterAt(p);'} dn*=(1.-.93*g)*smoothstep(.035,.12,L)*apMask(p.xz);
 if(n.y<.45){ vec2 w=vec2(p.x*n.z-p.z*n.x,p.y)/vec2(3.2,3.6); vec2 i=floor(w),f=fract(w); float on=step(h21(i*.37+7.),.34)*step(.18,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.8); float fa=smoothstep(1500.,3500.,d); return vec3(1.,.8,.52)*mix(on,.12,fa)*1.1*(1.-g); }
 float fw=max(d*.0016/max(abs(dot(n,normalize(p-uCam))),.12)/4.,1.), l=log2(fw), lo=floor(l); vec3 A=lamp(p.xz,26.*exp2(lo),dn),B=lamp(p.xz,26.*exp2(lo+1.),dn); return mix(A,B,l-lo)*1.9+vec3(1.,.6,.3)*dn*.05; }
void mainImage(const in vec4 c,const in vec2 uv,const in float depth,out vec4 o){
 o=c; if(vDist(depth)>350000.) return;
 vec3 p=wPos(uv,depth); vec3 n=normalize(cross(dFdx(p),dFdy(p))); if(n.y<0.) n=-n; if(c.a>.1&&c.a<.9) n=vec3(0.,1.,0.); float d=length(p-uCam); n=mix(n,vec3(0.,1.,0.),smoothstep(6000.,16000.,d));
 vec3 a=c.rgb; float L=dot(a,vec3(.3,.59,.11)); float g=clamp((a.g-max(a.r*.93,a.b))*22.,0.,1.);
 float t=ns(p.xz*.045)*.6+ns(p.xz*.013)*.4; vec3 fall=mix(vec3(1.5,.62,.16),mix(vec3(1.75,1.05,.22),vec3(1.05,.32,.14),step(.62,t)),smoothstep(.3,.7,t)); vec3 fa=fall*L*1.35;
 a=mix(a,fa,g*uAut*.85); if(d<1200.&&uNight<=0.){ float dn=ns(p.xz*1.35+p.y*.9)*.6+ns(p.zx*.47-p.y*.4)*.4; a*=mix(1.,.55+.9*dn,(1.-smoothstep(220.,1200.,d))*mix(.16,.8,g)); }
 float sn=smoothstep(.62,.86,n.y+(t-.5)*.25)*uSnow; a=mix(a,mix(vec3(L),a,.45)*.9,uSnow*.7*g); a=mix(a,vec3(.72,.76,.82)*(.55+.6*sqrt(L)),sn*.86);
 a*=mix(1.,.72,uWet*step(.8,n.y)); float wt=waterAt(p); if(wt>0.){ vec3 wc=mix(vec3(dot(a,vec3(.33))),a,.6)*.35+vec3(.010,.017,.014); float wf=smoothstep(4000.,14000.,d); a=mix(a,mix(wc,vec3(.024,.036,.036),wf),wt*mix(.9,1.,wf)); } if(uNight>0.) a=(a*vec3(.055,.075,.125)+city(p,n,a,g,L,d))*uNight; o=vec4(a,c.a); }`, { attributes: EffectAttribute.DEPTH, uniforms: new Map([...uniformsCam(), ['uAut', new Uniform(0)], ['uSnow', new Uniform(0)], ['uWet', new Uniform(0)], ['uNight', new Uniform(0)], ['uMask', new Uniform(null)], ['uHas', new Uniform(0)], ...maskU(), ...(IS_PIT ? [] : [['uCt', new Uniform(Array.from({ length: 8 }, () => new Vector4(0, 0, 0, 1e3)))], ['uAp', new Uniform(Array.from({ length: 10 }, () => new Vector3(1e7, 1e7, 1)))]])]) });
  }
}
// Görüş mesafesi: METAR görüşüne göre katmanlı pus
class HazeEffect extends Effect {
  constructor() {
    super('Haze', `${headGLSL} uniform float uB,uTop,uGnd,uNt,uWb,uIn; uniform vec3 uCol,uInC; ${depthGLSL}
void mainImage(const in vec4 c,const in vec2 uv,const in float depth,out vec4 o){
 vec2 n=(uv*2.-1.)*uTan; vec3 r=uR*n.x+uUp*n.y+uF; float k=length(r); vec3 dir=r/k; float z=vDist(depth); float D=min(z*k,60000.); vec3 b=c.rgb; if(uNt>0.&&z>uFar*.95){ float l=dot(b,vec3(.3,.55,.15)); b=mix(b,l*vec3(.62,.78,1.2),uNt); } if(z<uFar*.95) b*=mix(vec3(1.),vec3(1.28,1.02,.74),uWb);
 float H=uTop, y0=max(uCam.y-uGnd,0.), dy=dir.y; float e0=exp(-y0/H); float q=dy*D/H; float I=abs(q)<1e-4?D*e0:e0*D*(1.-exp(-clamp(q,-60.,60.)))/q;
 float f=1.-exp(-uB*max(I,0.)); b=mix(b,uCol,clamp(f,0.,1.)); if(uIn>0.) b=mix(b,uInC*(1.+.18*dir.y),1.-exp(-uIn*z*k)); o=vec4(b,c.a); }`, { attributes: EffectAttribute.DEPTH, uniforms: new Map([...uniformsCam(), ['uNt', new Uniform(0)], ['uWb', new Uniform(0)], ['uIn', new Uniform(0)], ['uInC', new Uniform(new Color())], ['uB', new Uniform(0)], ['uTop', new Uniform(900)], ['uGnd', new Uniform(300)], ['uCol', new Uniform(new Color())]]) });
  }
}
// Gece ışıkları: yakın şehirler, nüfusa göre parlaklık ve yayılım
const TOWNS = IS_PIT ? [] : CITIES.filter((c) => distLL(REGION.lat, REGION.lon, c[2], c[3]) < 170000).slice(0, 400).map((c) => { const p = llToWorld(c[2], c[3], 0), k = c[4] / 3e5; return { x: p.x, z: p.z, w: clamp(.42 * k ** .22, .16, .72), r: clamp(5600 * k ** .42, 1300, 21000) }; });
const FIELDS = IS_PIT ? [] : Object.keys(AIRPORTS).map((k) => { const p = apPos(k); return { x: p.x, z: p.z, r: clamp((NEAR.find((n) => n.a.id === k)?.a.len || 1000) * .5, 550, 2100) }; });
const LUMP = 15; const TOPY = IS_PIT ? 4000 : 9500;
export const QUALITY = {
  low: { name: 'Low', scale: .67, cap: 1.25, err: 24, shadow: 1024, tq: .8 },
  medium: { name: 'Medium', scale: .8, cap: 1.5, err: 12, shadow: 2048, tq: 1.2, ss: 1, bloom: true },
  high: { name: 'High', scale: .95, cap: 2, err: 8, shadow: 2048, tq: 1.4, ss: 1, bloom: true },
  ultra: { name: 'Ultra', scale: 1.15, cap: 2, err: 5, shadow: 4096, tq: 1.6, ss: 1, bloom: true },
};
if (MOB) { Object.assign(QUALITY.low, { scale: .6, cap: 1.5, err: 28, shadow: 512, tq: .5 }); Object.assign(QUALITY.medium, { scale: .67, cap: 2, err: 18, shadow: 1024, tq: .7, bloom: false }); Object.assign(QUALITY.high, { scale: .8, cap: 2, err: 13, shadow: 1024, tq: .9 }); delete QUALITY.ultra; }
export class World {
  constructor(canvas, q) {
    this.canvas = canvas; this.q = QUALITY[q]; this.qName = q;
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    r.toneMapping = NoToneMapping; r.toneMappingExposure = 10; r.shadowMap.enabled = true; r.shadowMap.type = PCFSoftShadowMap; r.info.autoReset = false;
    this.scene = new Scene(); this.cam = new PerspectiveCamera(60, 1, 1, 4e5);        // dış dünya
    this.near = new Scene(); this.ncam = new PerspectiveCamera(60, 1, .04, 6e4);       // uçak + ışıklar
    this.sun = new SunDirectionalLight({ distance: 40 }); this.sun.castShadow = true; const s = this.sun.shadow; s.mapSize.set(this.q.shadow, this.q.shadow); Object.assign(s.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 5, far: 75 }); s.bias = -.0008; s.normalBias = .022; s.radius = 2;
    this.sky = new SkyLightProbe(); for (const l of [this.sun, this.sky]) l.worldToECEFMatrix.copy(worldToECEF); this.amb = new AmbientLight(0xffffff, 1); this.near.add(this.sun, this.sun.target, this.sky, this.amb);
    this.sunDir = new Vector3(); this.moonDir = new Vector3(); this.sunWorld = new Vector3(); this.exposure = 10;
    this.airports = new Airports(Math.min(8, r.capabilities.getMaxAnisotropy())); this.scene.add(this.airports.group); this.near.add(this.airports.points); this.airports.points.material.depthTest = false; this.airports.points.renderOrder = -10;
    this.blob = this.makeBlob(); this.scene.add(this.blob); this.trees = new Trees(Math.min(4, r.capabilities.getMaxAnisotropy())); this.trees.setQ(q); this.scene.add(this.trees.group);
    this.ray = new Raycaster(); this.ray.firstHitOnly = true; this.gh = { x: 1e9, z: 1e9, msl: GND, t: 0 };
    this.time = 0; this.setupPost(); this.map = null; this.date = new Date();
  }
  blobJet() { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.filter = 'blur(5px)'; x.fillStyle = '#000'; x.translate(256, 256); const k = 12.4, P = (...a) => { x.beginPath(); a.forEach(([u, v], i) => i ? x.lineTo(u * k, v * k) : x.moveTo(u * k, v * k)); x.fill(); }; x.beginPath(); x.roundRect(-1.9 * k, -19.5 * k, 3.8 * k, 37 * k, 20); x.fill(); for (const s of [1, -1]) { P([s * 1.5, -5.5], [s * 17.3, 3.2], [s * 17.3, 4.6], [s * 6, 2.4], [s * 1.5, 2.6]); P([s * .4, 14.6], [s * 6.6, 18], [s * 6.6, 19.2], [s * .4, 18.6]); x.fillRect((s * 4.9 - 1) * k, -5.2 * k, 2 * k, 4.4 * k); } return new CanvasTexture(c); }
  makeBlob() { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.filter = 'blur(4px)'; x.fillStyle = '#000'; x.translate(128, 128); const k = 20; x.beginPath(); x.roundRect(-5.6 * k, -1.1 * k, 11.2 * k, 1.55 * k, 8); x.fill(); x.beginPath(); x.ellipse(0, .9 * k, .55 * k, 3.6 * k, 0, 0, 7); x.fill(); x.fillRect(-1.7 * k, 3.9 * k, 3.4 * k, .8 * k);
    const m = new Mesh(new PlaneGeometry(12.8, 12.8).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, opacity: .6, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 })); m.renderOrder = 3; m.visible = false; return m; }
  setupPost() {
    const q = this.q, cam = this.cam;
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: 0 });
    this.composer.autoRenderToScreen = true;
    const ap = this.ap = new AerialPerspectiveEffect(cam, { reconstructNormal: true, sunLight: true, skyLight: true, sky: true, albedoScale: .72, correctGeometricError: true }); treeLight(ap); ap.shadowRadius = 1; ap.shadowSampleCount = 4; ap.worldToECEFMatrix.copy(worldToECEF);
    const cl = this.clouds = new CloudsEffect(cam); setupClouds(cl, this.qName); cl.worldToECEFMatrix.copy(worldToECEF); this.cshade ||= new CloudShade();
    cl.events.addEventListener('change', (e) => { if (!this.cloudsOn) return; if (e.property === 'atmosphereOverlay') ap.overlay = cl.atmosphereOverlay; if (e.property === 'atmosphereShadow') ap.shadow = cl.atmosphereShadow; if (e.property === 'atmosphereShadowLength') ap.shadowLength = cl.atmosphereShadowLength; });
    this.season = new SeasonEffect(); this.haze = new HazeEffect(); this.tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    this.composer.addPass(new RenderPass(this.scene, cam)); this.composer.addPass(new EffectPass(cam, this.season));
    this.cloudPass = new EffectPass(cam, cl); this.cloudPass.enabled = false; 
    this.lit = new EffectPass(cam, cl, ap); this.litNo = new EffectPass(cam, ap); this.composer.addPass(this.lit); this.composer.addPass(this.litNo); this.lit.enabled = false;
    this.water = new WaterEffect(headGLSL, depthGLSL, uniformsCam()); this.water.uniforms.get('uSS').value = q.ss ? 1 : 0; this.waterPass = new EffectPass(cam, this.water); this.waterPass.enabled = false; this.composer.addPass(this.waterPass);
    if (IS_PIT) { const wfx = this.water, sfx = this.season, wp = this.waterPass; (this.maskP ||= waterMask(this.renderer.capabilities.getMaxAnisotropy())).then((t) => { for (const f of [wfx, sfx]) { f.uniforms.get('uMask').value = t; f.uniforms.get('uHas').value = 1; } wp.enabled = true; }, (e) => console.warn('Could not load water mask:', e.message)); } else if (this.mk) this.useMask();
    const last = [this.haze]; if (q.bloom) last.push(this.bloom = new BloomEffect({ mipmapBlur: true, levels: 6, radius: .72, intensity: .55, luminanceThreshold: 1, luminanceSmoothing: .05 })); last.push(this.tone, new LookEffect());
    this.composer.addPass(new EffectPass(cam, ...last)); this.composer.addPass(this.taau = new TaauPass());
    const tex = this.pre ||= new PrecomputedTexturesLoader({ format: 'binary' }).setType(this.renderer).load('./atmosphere');
    Object.assign(ap, tex); Object.assign(cl, tex); this.sun.transmittanceTexture = tex.transmittanceTexture; this.sky.irradianceTexture = tex.irradianceTexture;
    const rep = (t, m) => { t.minFilter = m ? LinearMipMapLinearFilter : LinearFilter; t.magFilter = LinearFilter; t.wrapS = t.wrapT = RepeatWrapping; if ('wrapR' in t) t.wrapR = RepeatWrapping; t.colorSpace = NoColorSpace; t.needsUpdate = true; return t; };
    const T = new TextureLoader(); T.load('./clouds/local_weather.png', (t) => { cl.localWeatherTexture = rep(t, 1); if (!this.cshade.W) this.cshade.weather(this.renderer, t); }); T.load('./clouds/turbulence.png', (t) => { cl.turbulenceTexture = rep(t, 1); });
    const vol = (u, n, cb) => new DataTextureLoader(Data3DTexture, parseUint8Array, { width: n, height: n, depth: n }).load(u, (t) => { t.format = RedFormat; cb(rep(t)); });
    vol('./clouds/shape.bin', CLOUD_SHAPE_TEXTURE_SIZE, (t) => { cl.shapeTexture = t; this.cshade.shape(t); }); vol('./clouds/shape_detail.bin', CLOUD_SHAPE_DETAIL_TEXTURE_SIZE, (t) => { cl.shapeDetailTexture = t; });
    new STBNLoader().load('./clouds/stbn.bin', (t) => { cl.stbnTexture = t; ap.stbnTexture = t; });
  }
  useMask() { const m = this.mk, F = this.mkF; for (const f of [this.water, this.season]) { const u = f.uniforms; if (F) { u.get('uFM').value = F.t; u.get('uFC').value.copy(F.c); u.get('uHF').value = 1; } u.get('uMask').value = m.t; u.get('uLT').value = m.L; u.get('uMC').value.copy(m.c); u.get('uTol').value = m.lakes ? 10 : 4; u.get('uHas').value = 1; } this.waterPass.enabled = true; }
  // Su maskesi, şehir ışıkları ve havaalanı lekeleri uçağın çevresini izler (Pittsburgh dışında)
  follow() {
    const p = this.cam.position, now = performance.now(); if (now - (this.fT || -1e9) < 900) return; this.fT = now; const u = this.season.uniforms, near = (L, k, f) => L.map((o) => [o, f(o, Math.hypot(o.x - p.x, o.z - p.z))]).sort((a, b) => b[1] - a[1]).slice(0, k);
    const ct = near(TOWNS, 8, (o, d) => o.w * o.r / (d + o.r)); u.get('uCt').value.forEach((v, i) => { const o = ct[i]?.[0]; o ? v.set(o.x, o.z, o.w, o.r) : v.set(0, 0, 0, 1e3); }); const af = near(FIELDS, 10, (o, d) => -d); u.get('uAp').value.forEach((v, i) => { const o = af[i]?.[0]; o ? v.set(o.x, o.z, o.r) : v.set(1e7, 1e7, 1); });
    const fc = this.mkF?.c; if (this.mk && !this.mfBusy && now > (this.mfT || 0) && (!fc || Math.hypot(fc.x - p.x, fc.y - p.z) > 70000)) { this.mfBusy = true; waterFar(Math.round(p.x / 40000) * 40000, Math.round(p.z / 40000) * 40000).then((m) => { const o = this.mkF; this.mkF = m; this.useMask(); o?.t.dispose(); }, (e) => { this.mfT = performance.now() + 60000; console.warn('Could not load distant water mask:', e.message); }).finally(() => { this.mfBusy = false; }); }
    const c = this.mk?.c, far = !c || Math.hypot(c.x - p.x, c.y - p.z) > 24000; if (far && !this.mkBusy && now > (this.mkT || 0)) { this.mkBusy = true; const g = 16000; waterAround(Math.round(p.x / g) * g, Math.round(p.z / g) * g, this.renderer.capabilities.getMaxAnisotropy()).then((m) => { const o = this.mk; this.mk = m; this.useMask(); o?.t.dispose(); o?.L.dispose(); }, (e) => { this.mkT = performance.now() + 30000; console.warn('Could not load water mask:', e.message); }).finally(() => { this.mkBusy = false; }); }
  }
  // Görüntü kalitesini uçuşu bozmadan değiştirir
  setQuality(k) {
    if (!QUALITY[k] || k === this.qName) return; this.q = QUALITY[k]; this.qName = k; const old = this.composer, sm = this.sun.shadow; sm.mapSize.set(this.q.shadow, this.q.shadow); sm.map?.dispose(); sm.map = null; sm.needsUpdate = true;
    for (const e of [this.season, this.water]) { e.uniforms.get('uMask').value = null; if (!IS_PIT) { e.uniforms.get('uLT').value = null; e.uniforms.get('uFM').value = null; } } this.fT = 0; this.trees.setQ(k); this.bloom = null; this.night = undefined; this.setupPost(); old.dispose(); if (this.weather) this.setWeather(this.weather, this.date, this.seasonSel); this.resize(this.w, this.h);
  }
  setMap(kind, key) {
    this.tiles?.dispose(); if (this.tiles) this.scene.remove(this.tiles.group); this.tiles = null; if (this.fb) this.scene.remove(this.fb.group); this.fb = null; this.map = kind; this.mapError = null; this.mapReady = false; this.gh.x = 1e9;
    if (kind === 'google' || kind === 'ion') {
      const t = this.tiles = new TilesRenderer();
      t.registerPlugin(kind === 'ion' ? new CesiumIonAuthPlugin({ apiToken: key, assetId: '2275207', autoRefreshToken: true }) : new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));
      t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: new DRACOLoader().setDecoderPath('./draco/').setWorkerLimit(MOB ? 3 : (navigator.hardwareConcurrency || 4) >= 8 ? 6 : 4) })); t.registerPlugin(new TileCompressionPlugin({ disableMipmaps: false })); t.registerPlugin(new UnloadTilesPlugin({ delay: MOB ? 1500 : 6000 }));
      const fp = new TileFlatteningPlugin(); t.registerPlugin(fp);
      this.airports.flat.forEach((m) => { const c = m.clone(); c.applyMatrix4(worldToECEF); c.updateMatrixWorld(true); fp.addShape(c, U.clone().negate(), { threshold: Infinity, thresholdMode: 'flatten' }); });
      t.group.matrixAutoUpdate = false; t.group.matrix.copy(ecefToWorld); t.group.matrixWorldNeedsUpdate = true;
      t.errorTarget = this.q.err; if (MOB) { t.lruCache.maxBytesSize = 3.6e8; t.lruCache.minBytesSize = 2.4e8; t.lruCache.maxSize = 4000; t.lruCache.minSize = 2500; } else { const big = (navigator.deviceMemory || 4) >= 8; t.lruCache.maxBytesSize = big ? 1.6e9 : 1.2e9; t.lruCache.minBytesSize = big ? 1.2e9 : 9e8; t.lruCache.maxSize = 12000; t.lruCache.minSize = 9000; } const an = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); t.downloadQueue.maxJobsPerOrigin = MOB ? 12 : 32; t.parseQueue.maxJobs = 6; t.maxDepth = Infinity;
      this.tcam = new PerspectiveCamera(); this.tq = null; t.setCamera(this.tcam); this.ahead = new Ahead(t); t.addEventListener('load-error', (e) => { if (!this.mapReady) { this.mapError = e.error?.message || 'Could not load map'; } }); this.upq = []; t.addEventListener('load-model', ({ scene, tile }) => { scene?.traverse((o) => { const m = o.material?.map; if (m) { if (tile?.priority === 3) this.upq.push([tile, o.material]); m.anisotropy = an; if (o.material.isMeshBasicMaterial) sharpMap(o.material); if (!m.generateMipmaps && !m.isCompressedTexture && !m.mipmaps?.length) m.generateMipmaps = true; if (m.minFilter === LinearFilter) m.minFilter = LinearMipMapLinearFilter; m.needsUpdate = true; } }); this.mapReady = true; this.mapError = null; });
      this.scene.add(t.group);
    } else { this.fb = new FallbackTerrain(this.renderer); this.fb.maxZ = 16; this.scene.add(this.fb.group); this.mapReady = true; }
  }
  setWeather(w, date, season) {
    this.seasonSel = season;
    this.weather = w; this.date = date; const cl = this.clouds, base = GND;
    const cov = this.cov = setLayers(cl, w, base); driftClouds(cl, w);
    this.cloudsOn = cov > 0 && this.cloudsWanted !== false; this.lit.enabled = this.cloudsOn; this.litNo.enabled = !this.cloudsOn;
    if (!this.cloudsOn) { this.ap.overlay = null; this.ap.shadow = null; this.ap.shadowLength = null; } else { this.ap.overlay = cl.atmosphereOverlay; this.ap.shadow = cl.atmosphereShadow; }
    const v = w.visSm * 1609.34; this.beta = w.visSm >= 10 ? .000009 : 3.0 / v; this.hazeTop = w.visSm < 3 && !w.precip ? 130 : 1100;
    const lat = Math.abs(LAT0), m = (date.getMonth() + date.getDate() / 31 + (LAT0 < 0 ? 6 : 0)) % 12; const S = this.season.uniforms;
    let aut = 0, snow = 0; if (season === 'auto') { aut = smooth(8.7, 9.5, m) * (1 - smooth(10.4, 11, m)) * smooth(33, 39, lat); snow = 0; } else if (season === 'sonbahar') aut = lat > 30 ? 1 : .2; else if (season === 'kis') snow = lat > 38 ? .95 : 0; if (w.precip === 'snow') snow = Math.max(snow, .85);
    S.get('uAut').value = aut; S.get('uSnow').value = snow; S.get('uWet').value = w.precip === 'rain' ? 1 : 0; this.sunUpdate();
  }
  sunUpdate() {
    getSunDirectionECEF(this.date, this.sunDir); getMoonDirectionECEF(this.date, this.moonDir); for (const e of [this.ap, this.clouds, this.sun, this.sky]) e.sunDirection.copy(this.sunDir); this.ap.moonDirection.copy(this.moonDir);
    const E = ecefToWorld.elements, s = this.sunDir; this.sunWorld.set(E[0] * s.x + E[4] * s.y + E[8] * s.z, E[1] * s.x + E[5] * s.y + E[9] * s.z, E[2] * s.x + E[6] * s.y + E[10] * s.z).normalize();
    const el = Math.asin(clamp(this.sunWorld.y, -1, 1)) * 57.2958; this.sunEl = el;
    this.expT = el > 25 ? lerp(10, 6.2, smooth(25, 65, el)) : el > 5 ? lerp(15, 10, (el - 5) / 20) : el > -2 ? lerp(42, 15, (el + 2) / 7) : el > -8 ? lerp(420, 42, (el + 8) / 6) : 700; const nt = el < -5; if (nt !== this.night) { this.night = nt; this.ap.sunLight = this.ap.skyLight = !nt; } this.exposure ||= this.expT;
  }
  // İç çözünürlük: dünya bu ölçekte çizilir. Kokpit, göstergeler ve son görüntü her zaman ekran çözünürlüğündedir.
  get scale() { return this.res === 'net' ? Math.max(1, this.q.scale) : this.res === 'hiz' ? .5 : clamp(this.q.scale * (this.dyn || 1), .5, 1.25); }
  resize(w, h) {
    this.w = w; this.h = h; const r = this.renderer, pr = this.pr = Math.min(window.devicePixelRatio || 1, this.q.cap), s = this.scale; if (r.getPixelRatio() !== pr) r.setPixelRatio(pr); const z = r.getSize(new Vector2()); if (z.x !== w || z.y !== h) r.setSize(w, h, false);
    const iw = Math.max(16, Math.round(w * pr * s)), ih = Math.max(16, Math.round(h * pr * s)), gd = r.getDrawingBufferSize; r.getDrawingBufferSize = (v) => v.set(iw, ih); try { this.composer.setSize(w, h, false); } finally { r.getDrawingBufferSize = gd; } this.taau.setNative(w * pr, h * pr); this.inner = [iw, ih]; mip.value = Math.max(-1.2, Math.min(0, Math.log2(s)) - .35);
    for (const c of [this.cam, this.ncam]) { c.aspect = w / h; c.updateProjectionMatrix(); } this.airports.points.material.uniforms.uH.value = h * pr;
  }
  setPose(pos, quat, fov) { for (const c of [this.cam, this.ncam]) { c.position.copy(pos); c.quaternion.copy(quat); if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); } } }
  // Zemin yüksekliği (MSL m). Pistte kesin değer, dışarıda karo veya yükseklik verisi.
  ground(x, z, force) {
    const rw = runwayMsl(x, z); if (rw !== null) { this.gh.valid = true; return rw; }
    if (this.fb) { const h = this.fb.height(x, z); if (h !== null) this.gh.msl = h; return this.gh.msl; }
    const g = this.gh, now = performance.now(), d = Math.hypot(x - g.x, z - g.z); if (!force && (now - g.t < 90 || (d < 1.2 && now - g.t < 2000))) return g.smooth ?? g.msl;
    this.ray.set(new Vector3(x, TOPY, z), new Vector3(0, -1, 0)); this.ray.far = TOPY + 2500; this.ray.near = Math.max(0, TOPY - (this.probeY ?? TOPY) - 3);
    const hit = this.tiles && this.mapReady ? this.ray.intersectObject(this.tiles.group, true)[0] : null; this.ray.near = 0; if (hit) { g.msl = mslOf(hit.point); const cl = clearMsl(x, z); if (cl !== null && g.msl > cl && g.msl < cl + LUMP) g.msl = cl; g.valid = true; } g.x = x; g.z = z; g.t = now; g.smooth = g.smooth == null || force || Math.abs(g.smooth - g.msl) > 4 ? g.msl : lerp(g.smooth, g.msl, .45); return g.smooth;
  }
  probe(x, z) { this.ray.set(new Vector3(x, TOPY, z), new Vector3(0, -1, 0)); this.ray.near = 0; this.ray.far = TOPY + 2500; const h = this.ray.intersectObject(this.tiles.group, true)[0]; return h ? mslOf(h.point) : null; }
  hitTest(a, b) { if (!this.tiles || !this.mapReady) return null; const d = b.clone().sub(a), L = d.length(); if (L < .01) return null; this.ray.set(a, d.multiplyScalar(1 / L)); this.ray.near = 0; this.ray.far = L + 2.5; this.ray.firstHitOnly = false; const all = this.ray.intersectObject(this.tiles.group, true); this.ray.firstHitOnly = true;
    // Pistin üstünde engel olmaz; yaklaşma hattında alçak ağaç ve kaba ağ çıkıntıları sayılmaz
    for (const h of all) { const p = h.point; if (runwayMsl(p.x, p.z) !== null) continue; const cl = clearMsl(p.x, p.z); if (cl !== null && mslOf(p) < cl + LUMP) continue; return h; } return null; }
  shadowBlob(pos, q, gmsl, night) { const b = this.blob, h = mslOf(pos) - gmsl, s = this.sunWorld; { const j = (this.bodyR || 7) > 8; b.userData.m ||= b.material.map; if (b.userData.j !== j) { b.userData.j = j; b.material.map = j ? (this.blobJ ||= this.blobJet()) : b.userData.m; b.scale.setScalar(j ? 41 / 12.8 : 1); b.material.needsUpdate = true; } } b.visible = h < 90 && s.y > .08 && this.cov < .9; if (!b.visible) return; const k = h / s.y, f = new Vector3(-1, 0, 0).applyQuaternion(q); const x = pos.x - s.x * k, z = pos.z - s.z * k; b.position.set(x, yOfMsl(x, z, gmsl) + .12, z); b.rotation.y = Math.atan2(-f.x, -f.z); b.material.opacity = .62 * (1 - h / 95) * (1 - this.cov * .5); }
  render(dt) {
    this.time += dt; const cam = this.cam, r = this.renderer; cam.updateMatrixWorld(); this.ncam.updateMatrixWorld(); r.info.reset();
    if (this.cloudsOn) fadeHigh(this.clouds, mslOf(cam.position));
    const ov = this.under = underDeck(this.clouds, this.cov, mslOf(cam.position)); this.exposure = lerp(this.exposure, this.expT * (1 + .5 * ov), Math.min(1, dt * 1.5)); r.toneMappingExposure = this.exposure;
    { const R = this.bodyR || 7, near = this.cockpit && R > 8, r = near ? 5 : R; if (this.shR !== r) { this.shR = r; const s = this.sun.shadow; Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 5, far: 75 }); s.camera.updateProjectionMatrix(); s.bias = -.0008 * Math.max(1, r / 9); s.normalBias = .022 * Math.max(1, r / 8); this.shB = null; } this.sun.target.position.copy(near ? cam.position : this.focus || cam.position); } this.sun.target.updateMatrixWorld(); this.sun.update(); this.sky.position.copy(cam.position); this.sky.updateMatrixWorld(); this.sky.update();
    const shade = lerp(this.cov > .3 && this.cov <= .7 ? .8 : 1, .12, ov), lit = this.cshade.update(dt, this.clouds, this.focus || cam.position, cam.position, this.sunWorld, this.cloudsOn); this.sun.intensity = lerp(lerp(.2, 1, lit), .12, ov); this.sky.intensity = lerp(1.1, 2.1, ov);
    const e = cam.matrixWorld.elements, tan = Math.tan(cam.fov * Math.PI / 360);
    for (const fx of [this.season, this.haze, this.water]) { const u = fx.uniforms; u.get('uNear').value = cam.near; u.get('uFar').value = cam.far; u.get('uTan').value.set(tan * cam.aspect, tan); u.get('uCam').value.copy(cam.position); u.get('uR').value.set(e[0], e[1], e[2]); u.get('uUp').value.set(e[4], e[5], e[6]); u.get('uF').value.set(-e[8], -e[9], -e[10]); }
    this.season.uniforms.get('uNight').value = this.night ? 1 / this.exposure : 0;
    const H = this.haze.uniforms; H.get('uB').value = this.beta * (this.cov > .7 ? lerp(.12, 1, ov) : 1); H.get('uNt').value = .8 * (1 - smooth(-9, -5, this.sunEl)); const ci = this.cshade, day = smooth(-7, 5, this.sunEl), ib = lerp(.012, .42, day) * lerp(.65, 1.25, ci.hf) / this.exposure; H.get('uIn').value = ci.in > .004 ? Math.min(.05, ci.in * .6) : 0; H.get('uInC').value.setRGB(ib * lerp(1.12, 1, smooth(3, 20, this.sunEl)), ib, ib * lerp(.86, 1.04, smooth(3, 20, this.sunEl))); H.get('uWb').value = this.cloudsOn && !this.night ? ov * (this.cov >= 1 ? 1 : .65) : 0; this.clouds.cloudsPass.currentMaterial.uniforms.uGain.value = lerp(this.cov > .7 ? 1.25 : 1.8, .2, 1 - smooth(-7, -1, this.sunEl)); H.get('uTop').value = this.hazeTop; H.get('uGnd').value = GND - (this.hazeTop < 200 ? 36 : 91); const sc = this.sky.sh.coefficients[0], sl = this.sun.color, am = (sc.x + sc.y + sc.z) / 3 * (this.cockpit ? .75 : .05) + (this.sunEl < -1 ? (this.cockpit ? 1.6 : .5) / this.exposure : 0); this.amb.color.setRGB(am * 1.08, am, am * .88); H.get('uCol').value.setRGB(sc.x * .30 + sl.r * .045 * shade, sc.y * .30 + sl.g * .045 * shade, sc.z * .30 + sl.b * .045 * shade); if (ov > 0) { const c = H.get('uCol').value, l = c.r * .3 + c.g * .55 + c.b * .15; c.setRGB(lerp(c.r, l * .97, ov * .7), lerp(c.g, l, ov * .7), lerp(c.b, l * 1.06, ov * .7)); }
    this.airports.points.material.uniforms.uI.value = (this.sunEl < 4 || this.weather?.visSm < 5 ? 1.5 : .75) / this.exposure;
    this.airports.update(cam.position); if (!IS_PIT) this.follow();
    if (this.tiles) this.tileStep(cam); this.fb?.update(cam.position, this.q.tq);
    const W = this.water.uniforms, co = this.sky.sh.coefficients; if (this.waterPass.enabled) { this.sky.sh.coefficients.forEach((v, i) => W.get('uSH').value[i].copy(v)); W.get('uSun').value.copy(this.sunWorld); W.get('uSunE').value.set(sl.r, sl.g, sl.b).multiplyScalar(shade * (this.cov > .7 ? .1 : 1)); const hc = H.get('uCol').value; W.get('uHz').value.set(hc.r, hc.g, hc.b); W.get('uT').value = this.time % 3600; W.get('uWind').value = Math.min(30, this.weather?.wind || 0); W.get('uPV').value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); }
    if (this.bloom) this.bloom.luminanceMaterial.threshold = (this.night ? .9 : 1.15) / this.exposure;
    const ek = Math.round(this.sunEl * 2) + '/' + this.cov.toFixed(1) + '/' + Math.round(ov * 3) + '/' + (co[0].x > 0) + '/' + Math.round(Math.log2(this.exposure)); if (ek !== this.envKey && (co[0].lengthSq() > 0 || this.night)) { this.envKey = ek; this.makeEnv(co, sl, shade); }
    r.toneMapping = NoToneMapping; r.autoClear = true; r.shadowMap.autoUpdate = false; this.trees.update(cam.position, mslOf(cam.position), this.gh.msl, this.tiles && this.mapReady ? (x, z) => this.probe(x, z) : null, this.sunWorld); this.taau.begin(cam, e, tan); for (const fx of [this.season, this.haze, this.water]) fx.uniforms.get('uJ').value.copy(this.taau.jit); this.composer.render(dt); this.taau.end(cam);
    const si = this.sky.intensity; if (this.env) this.sky.intensity = 0; r.setRenderTarget(null); r.autoClear = false; r.clearDepth(); r.toneMapping = CustomToneMapping; nearMats(this.near); this.shadowTick(r); r.render(this.near, this.ncam); this.shadowSave(r); this.sky.intensity = si;
  }
  // Uçağın gölge haritası her dört karede bir çizilir; aradaki karelerde uçakla birlikte taşınır
  shadowTick(r) { const m = this.body?.matrixWorld, sh = this.sun.shadow; this.shN = ((this.shN ?? 3) + 1) % 4; const on = !m || this.shN === 0 || !this.shB || !sh.map; r.shadowMap.autoUpdate = on; this.shOn = on; if (!on) sh.matrix.copy(this.shB).multiply(this._sm ||= new Matrix4()).multiply(new Matrix4().copy(m).invert()); }
  shadowSave(r) { if (this.shOn && this.body) { (this.shB ||= new Matrix4()).copy(this.sun.shadow.matrix); (this._sm ||= new Matrix4()).copy(this.body.matrixWorld); } }
  // Uçağın gövdesine yansıyan ortam: gökyüzü, ufuk ve yer
  makeEnv(co, sl, shade) {
    const w = 64, h = 32, d = new Float32Array(w * h * 4), s = this.sunWorld, sky = this.sky.intensity, hz = this.haze.uniforms.get('uCol').value, up = Math.max(0, s.y), moon = this.night ? .10 / this.exposure : 0;
    const Eg = ['x', 'y', 'z'].map((k, i) => (sl[['r', 'g', 'b'][i]] * shade * up + co[0][k] * .8862 * sky) / Math.PI * [.13, .135, .085][i]), hc = [hz.r, hz.g, hz.b];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const th = (y + .5) / h * Math.PI - Math.PI / 2, ph = ((x + .5) / w - .5) * 2 * Math.PI, dy = Math.sin(th), dx = Math.cos(ph) * Math.cos(th), dz = Math.sin(ph) * Math.cos(th), sd = Math.max(0, dx * s.x + dy * s.y + dz * s.z), i = (y * w + x) * 4;
      ['x', 'y', 'z'].forEach((k, j) => { const zen = Math.max(0, (co[0][k] * .2821 + .4886 * co[1][k] * dy)) * sky * 1.05, a = smooth(0, .45, dy), gl = sl[['r', 'g', 'b'][j]] * shade * .05 * sd ** 6; d[i + j] = (dy > 0 ? lerp(hc[j] * 1.15, zen, a) + gl : lerp(hc[j], Eg[j], smooth(0, .18, -dy))) + moon * [.5, .6, 1][j]; }); d[i + 3] = 1; }
    const t = new DataTexture(d, w, h, RGBAFormat, FloatType); t.mapping = EquirectangularReflectionMapping; t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; this.pm ||= new PMREMGenerator(this.renderer); const o = this.env; this.env = this.pm.fromEquirectangular(t); this.near.environment = this.env.texture; o?.dispose(); t.dispose();
  }
  // Karo taraması işlemciyi yorar; her karede değil, bakış belirgin değişince ya da ~50 ms'de bir yapılır. Tarama açısı biraz geniştir, kenarda boşluk kalmaz.
  // Her karede yalnızca birkaç harita parçası açılır. Kare uzarsa sayı düşer, akıcıysa yavaşça artar; uçuş takılmaz.
  pace(raw) {
    const t = this.tiles; if (!t) return; const q = t.parseQueue; if (!q.paced) { q.paced = true; q.left = 0; this.rate = 1.5; const run = q.tryRunJobs.bind(q); q.tryRunJobs = () => { if (q.free) { q.maxJobs = 28; return run(); } const n = Math.floor(q.left); if (n < 1 || !q.items.length) return; const b = q.items.length; q.maxJobs = Math.min(20, q.currJobs + n); run(); q.left -= b - q.items.length; }; }
    q.free = !!this.settling; const med = this.med = this.med ? lerp(this.med, clamp(raw, 5, 120), .03) : raw, top = q.items.length ? q.items[q.items.length - 1].priority : 0;
    // Alt sınır saniyeye göredir: görünen yer için 42, ilerisi için 30 parça; yavaş bilgisayarda karede en çok 1,5
    const lo = clamp(med * (top === 2 ? .03 : .042), .4, 1.5); if (raw > med + 20) this.rate = Math.max(lo, this.rate * .8); else this.rate = clamp(this.rate + .02, lo, Math.max(lo, 2)); q.left = Math.min(q.left + this.rate, 4); if (q.items.length) q.scheduleJobRun();
    // Dokular ekran kartına, parçalar topluca görünmeden önce azar azar gönderilir
    const U = this.upq; for (let i = 0; U && U.length && i < (this.settling ? 12 : 2); i++) { const [tile, m] = U.shift(); if (tile.internal?.loadingState === 4 && m.map?.image) this.renderer.initTexture(m.map); }
  }
  tileStep(cam) {
    const t = this.tiles, c = this.tcam, now = performance.now(), q = this.tq, cu = this.tCost || 0;
    // Yavaş bilgisayarda tarama seyrekleşir, işlemci uçuşa ve harita açmaya kalır
    if (q && this.mapReady && (now - q.t < cu * 3 || ((now - q.t < Math.max(50, cu * 6) || !q.n++) && q.q.angleTo(cam.quaternion) < .02 && Math.abs(q.f - cam.fov) < .3 && q.p.distanceToSquared(cam.position) < 1600))) return;
    this.tq = { n: 0, t: now, q: cam.quaternion.clone(), p: cam.position.clone(), f: cam.fov }; const f = Math.min(120, cam.fov + 4 + Math.min(5, cu * .12)), m = Math.tan(f * Math.PI / 360) / Math.tan(cam.fov * Math.PI / 360); c.position.copy(cam.position); c.quaternion.copy(cam.quaternion); c.fov = f; c.aspect = cam.aspect; c.near = cam.near; c.far = cam.far; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    t.setCamera(c); t.errorTarget = this.q.err * (this.scale < .55 ? 1.25 : 1); const k = Math.max(.8, Math.min(1, this.scale)) * m; t.setResolution(c, this.w * this.pr * k, this.h * this.pr * k); this.ahead.update(this.aheadWanted === false ? null : this.motion, cam, this.w * this.pr, this.h * this.pr, cu, this.ft); const b = performance.now();
    // Ufka yakın karolar çok yatık görünür; uzakta daha az ayrıntı istenir. Yüksekten bakınca bu sınır uzaklaşır.
    t.errorFalloff = t.errorTarget * 1.25; t.errorFalloffDensity = 1 / Math.max(11000, 4.5 * (mslOf(cam.position) - (this.gh.msl || 0))); t.update(); this.ahead.stale(); this.tCost = lerp(cu, performance.now() - b, .15);
  }
  get loading() { return this.fb ? (this.fb.loaded < 12 ? this.fb.loaded / 12 : 1) : this.tiles ? (this.mapReady ? clamp(this.tiles.loadProgress ?? .5, 0, 1) : 0) : 0; }
  attributions() { if (!this.tiles) return (US ? 'Imagery: USGS The National Map' : 'Imagery: Sentinel-2 cloudless © EOX (Copernicus Sentinel 2020)') + ' · Elevation: Mapzen/AWS Terrain Tiles'; return (this.tiles.getAttributions() || []).map((a) => a.type === 'image' ? '' : a.value).filter(Boolean).join(' · '); }
}
