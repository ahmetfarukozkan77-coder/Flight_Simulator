// Görüntü: Google 3B karolar veya yedek harita + fiziksel atmosfer + hacimsel bulut
import { AmbientLight, BufferAttribute, BufferGeometry, DoubleSide, ShaderMaterial, ClampToEdgeWrapping, Data3DTexture, HalfFloatType, LinearFilter, LinearMipMapLinearFilter, Matrix4, Mesh, NoColorSpace, NoToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Raycaster, RedFormat, RepeatWrapping, Scene, TextureLoader, Uniform, Vector2, Vector3, Vector4, WebGLRenderer, MeshBasicMaterial, CanvasTexture, Color, CustomToneMapping, DataTexture, EquirectangularReflectionMapping, FloatType, PMREMGenerator, RGBAFormat, ShaderChunk, Matrix3, Sphere } from 'three';
import { BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { AerialPerspectiveEffect, PrecomputedTexturesLoader, SkyLightProbe, SunDirectionalLight, getECIToECEFRotationMatrix, getMoonDirectionECEF, getSunDirectionECEF } from '@takram/three-atmosphere';
import { CLOUD_SHAPE_DETAIL_TEXTURE_SIZE, CLOUD_SHAPE_TEXTURE_SIZE, CloudsEffect } from '@takram/three-clouds';
import { DataTextureLoader, STBNLoader, parseUint8Array } from '@takram/three-geospatial';
import { TilesRenderer } from '3d-tiles-renderer';
import { CesiumIonAuthPlugin, GoogleCloudAuthPlugin, TileCompressionPlugin, UnloadTilesPlugin, GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Ahead } from './ahead.js';
import { Flats } from './flat.js';
import { Sweep } from './sweep.js';
import { Slopes, flatTex, turn } from './ground.js';
import { ecefToWorld, worldToECEF, clamp, lerp, smooth, mslOf, yOfMsl, FT, LAT0, U, llToWorld, llhToEcef, worldToLL } from './geo.js';
import { MOB } from './mob.js';
import { RELIEF, RELIEF_HEAD, ReliefPass } from './relief.js';
import { AIRPORTS, Airports, GND, apPos, clearMsl, runwaysIn, runwayMsl, strips } from './airport.js';
import { CITIES, IS_PIT, NEAR, REGION, US, distLL, geoid } from './region.js';
import { MASK, WaterEffect, maskU, waterAround, waterFar, waterGLSL, waterMask } from './water.js';
import { FallbackTerrain, elevPoint, mip, sharpMap } from './terrain.js';
import { TaauPass } from './taau.js';
import { Trees } from './trees.js';
import { CityLights, NightPass } from './citylights.js';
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
// Uçağın kendi ışıkları (seyir, çakar, iniş) gövdeye gece vurur. Gündüz tek bir koşulla atlanır, ek yük getirmez.
export const NL = { uNO: { value: 0 }, uNP: { value: Array.from({ length: 6 }, () => new Vector3()) }, uNC: { value: Array.from({ length: 6 }, () => new Vector3()) } };
const NLG = `#include <lights_fragment_end>
 if(uNO>.5){ vec3 nv0=normalize(vViewPosition); for(int i=0;i<6;i++){ vec3 lv=uNP[i]+vViewPosition; float d2=dot(lv,lv)+.03; vec3 ld=lv*inversesqrt(d2); float nl=max(dot(normal,ld)*.9+.1,0.), sp=pow(max(dot(normal,normalize(ld+nv0)),0.),mix(140.,10.,roughnessFactor))*(1.-roughnessFactor)*1.1; reflectedLight.directDiffuse+=uNC[i]*(diffuseColor.rgb*nl*2.2+sp*1.5)/d2; } }`;
const nearLit = (s) => { if (!s.fragmentShader.includes('#include <lights_fragment_end>') || !s.fragmentShader.includes('roughnessmap_fragment')) return; Object.assign(s.uniforms, NL); s.fragmentShader = 'uniform float uNO; uniform vec3 uNP[6],uNC[6];\n' + s.fragmentShader.replace('#include <lights_fragment_end>', NLG); };
const nearMats = (root) => root.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) if (!nearDone.has(m)) { nearDone.add(m); const f = Object.hasOwn(m, 'onBeforeCompile') ? m.onBeforeCompile : null; const lit = m.isMeshStandardMaterial && !m.userData.ic; m.onBeforeCompile = (s, r) => { f?.call(m, s, r); stripLog(s); if (lit) nearLit(s); }; { const k = m.customProgramCacheKey.bind(m), z = (f ? '' : 'yakin') + (lit ? 'L' : ''); m.customProgramCacheKey = () => (f ? k() + f.toString() : '') + z; } m.needsUpdate = true; } });
// Ağaç pikselleri (saydamlık .25-.75) için yüzey yönü derinlikten değil, tacın yuvarlak biçiminden alınır.
// Derinlikten türetilen yön yapraktan yaprağa değiştiği için alçak güneşte ağaçlar göz kırpıyordu.
const wideNormal = (s) => {
  const a = 'void mainImage(', b = 'viewNormal = normalize(cross(dVPdx, dVPdy));'; if (s.split(a).length !== 2 || s.split(b).length !== 2) { console.error('wide normal'); return s; }
  return s.replace(a, RELIEF_HEAD + a).replace(b, RELIEF);
};
const treeLight = (ap) => { const s = ap.getFragmentShader(), a = 'vec3 normalECEF = (worldToECEFMatrix * vec4(worldNormal, 0.0)).xyz;', b = 'outputColor = vec4(radiance, inputColor.a);'; if (!s.includes(a) || !s.includes(b)) { console.error('tree light'); return; } ap.setFragmentShader(wideNormal(s).replace(a, a + ' if(inputColor.a>.1&&inputColor.a<.9){ float tv=clamp((inputColor.a-.25)*4.-1.,-1.,1.); vec3 tu=normalize(positionECEF); vec3 tp=tu-sunDirection*dot(tu,sunDirection)+vec3(1e-5); normalECEF=normalize(sunDirection*tv+normalize(tp)*sqrt(max(0.,1.-tv*tv))); }').replace(b, 'outputColor = vec4(radiance, 1.0);')); };
class LookEffect extends Effect { constructor() { super('Look', `${LOOK} void mainImage(const in vec4 c,const in vec2 uv,out vec4 o){ o=vec4(ucLook(c.rgb),c.a); }`); } }
// Mevsim: albedo üzerinde sonbahar rengi ve kar
const apPts = Object.keys(AIRPORTS).filter((k) => k !== 'KAGC' && k !== 'KPIT').map((k) => { const p = apPos(k); return `m*=smoothstep(550.,850.,distance(q,vec2(${p.x.toFixed(0)}.,${p.z.toFixed(0)}.)));`; }).join('');
class SeasonEffect extends Effect {
  constructor() {
    super('Season', `${headGLSL} uniform float uAut,uSnow,uWet,uNight,uTw,uRd,uLi,uSt,uWn; uniform sampler2D uPL,uDN; uniform vec3 uPC,uLp,uLd,uSp,uGl; uniform vec4 uMo; ${IS_PIT ? '' : 'uniform vec4 uCt[8]; uniform vec3 uAp[10];'} ${depthGLSL} ${waterGLSL}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec3 lamp(vec2 q,float s,float dn){vec2 i=floor(q/s); float h=h21(i*.731+s*.013); if(h>dn) return vec3(0.); vec2 c2=(i+.3+.4*vec2(h21(i+3.7),h21(i*1.3+9.1)))*s; float r=length(q-c2)/(s*.12); float k=h21(i+21.3); return mix(vec3(1.,.55,.2),vec3(1.,.86,.66),step(.6,k))*(.5+.9*k)*exp(-r*r*1.6);}
float apMask(vec2 q){float m=1.;${IS_PIT ? apPts : 'for(int i=0;i<10;i++) m*=smoothstep(uAp[i].z,uAp[i].z+400.,distance(q,uAp[i].xy));'} return m;}
// Gece yeryüzü: ay ışığı, sokak lambalarının yola düşen ışığı, pencereler ve uçağın kendi ışıkları
vec3 city(vec3 p,vec3 n,vec3 a,float g,float L,float d){
 ${IS_PIT ? 'float dt=length(p.xz-vec2(-6000.,-9650.)); float dn=.16+.62*exp(-dt/5200.);' : 'float dn=.03; for(int i=0;i<8;i++) dn+=uCt[i].z*exp(-distance(p.xz,uCt[i].xy)/uCt[i].w); dn=min(dn,.8);'} dn*=mix(.6,1.25,ns(p.xz*.0011)); ${IS_PIT ? 'float ms=p.y+dot(p.xz,p.xz)/12742000.; if(n.y>.45) dn*=smoothstep(221.5,225.,ms); dn*=smoothstep(650.,1000.,length(p.xz))*smoothstep(2300.,2900.,length(p.xz-vec2(-25800.,-15200.)));' : 'if(n.y>.45) dn*=1.-waterAt(p);'} float am=apMask(p.xz); vec2 pq=(p.xz-uPC.xy)/uPC.z+.5,pe=min(pq,1.-pq); float pin=uRd*smoothstep(0.,.07,min(pe.x,pe.y)); float den=pin>0.?texture2D(uDN,pq).r:0.;
 vec3 far=a*vec3(1.,.64,.36)*dn*am*.13; dn*=(1.-.93*g)*smoothstep(.035,.12,L)*am;
 if(n.y<.45&&uWn>.5){ dn=mix(dn,den*.8,pin); vec2 w=vec2(p.x*n.z-p.z*n.x,p.y)/vec2(3.2,3.6); vec2 i=floor(w),f=fract(w); float hw=h21(i*.37+7.), hc=h21(i*.61+3.); float on=step(hw,.24)*step(.18,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.8); float fa=smoothstep(700.,2200.,d); vec3 wc=hc<.62?vec3(1.,.74,.44):hc<.88?vec3(1.,.88,.7):vec3(.78,.88,1.); vec2 bi=floor(w/vec2(2.,3.)); float bh=h21(bi*.53+11.); vec3 fw=mix(vec3(1.,.74,.44),vec3(.86,.92,1.),step(.7,h21(bi*.29+5.)))*(step(.62,bh)*(.10+.5*fract(bh*53.))*.55+.012); float gr=smoothstep(.0,.02,a.g-max(a.r,a.b)); return mix(wc*(.35+.9*fract(hw*37.))*on,fw*(1.-.6*smoothstep(3000.,9000.,d)),fa)*smoothstep(.08,.5,dn)*smoothstep(.05,.11,L)*(1.-gr)*(1.-g); }
 if(pin>0.||uRd>.5){ vec3 pl=pin>0.?texture2D(uPL,pq).rgb:vec3(0.); return mix(far,(mix(vec3(dot(a,vec3(.3,.6,.1))),a,.3)*.8+.035)*pl*pl*mix(1.05,1.9,smoothstep(250.,1800.,d))+a*vec3(1.,.66,.4)*den*.06,pin); }
 float fw=max(d*.0016/max(abs(dot(n,normalize(p-uCam))),.12)/4.,1.), l=log2(fw), lo=floor(l); vec3 A=lamp(p.xz,26.*exp2(lo),dn),B=lamp(p.xz,26.*exp2(lo+1.),dn); return mix(A,B,l-lo)*1.5+far; }
// Kenarlarda iki katman arasındaki birkaç santimlik fark dik yüzey sanılmasın: her yönde derinliği yakın olan komşu kullanılır
vec3 flatN(vec2 uv,vec3 p){ vec2 e=vec2(dFdx(uv.x),dFdy(uv.y)); vec3 a=wPos(uv+vec2(e.x,0.),0.)-p,b=p-wPos(uv-vec2(e.x,0.),0.),c=wPos(uv+vec2(0.,e.y),0.)-p,d=p-wPos(uv-vec2(0.,e.y),0.); float A=abs(dot(a,uF)),B=abs(dot(b,uF)),C=abs(dot(c,uF)),D=abs(dot(d,uF)); vec3 n=cross(A<B?a:b,C<D?c:d); n/=max(length(n),1e-9); return n.y<0.?-n:n; }
vec3 own(vec3 p,vec3 n,vec3 a){ vec3 o=vec3(0.); if(uLi>0.){ vec3 v=p-uLp; float r2=dot(v,v); v*=inversesqrt(r2); float c=dot(v,uLd); o+=vec3(1.,.95,.86)*uLi*(smoothstep(.955,.992,c)+.12*smoothstep(.8,.97,c))/(r2+30.)*(.25+.75*max(-dot(n,v),0.)); } if(uSt>0.){ vec3 v=p-uSp; float r2=dot(v,v); o+=vec3(.88,.94,1.)*uSt/(r2+40.)*max(-dot(n,v)*inversesqrt(r2),0.); } return a*o; }
void mainImage(const in vec4 c,const in vec2 uv,const in float depth,out vec4 o){
 o=c; if(vDist(depth)>350000.) return;
 vec3 p=wPos(uv,depth); vec3 n=normalize(cross(dFdx(p),dFdy(p))); if(n.y<0.) n=-n; if(c.a>.1&&c.a<.9) n=vec3(0.,1.,0.); float d=length(p-uCam); n=mix(n,vec3(0.,1.,0.),smoothstep(6000.,16000.,d));
 vec3 a=c.rgb; float L=dot(a,vec3(.3,.59,.11)); float g=clamp((a.g-max(a.r*.93,a.b))*22.,0.,1.);
 float t=ns(p.xz*.045)*.6+ns(p.xz*.013)*.4; vec3 fall=mix(vec3(1.5,.62,.16),mix(vec3(1.75,1.05,.22),vec3(1.05,.32,.14),step(.62,t)),smoothstep(.3,.7,t)); vec3 fa=fall*L*1.35;
 a=mix(a,fa,g*uAut*.85); if(d<1200.&&uNight<=0.){ float dn=ns(p.xz*1.35+p.y*.9)*.6+ns(p.zx*.47-p.y*.4)*.4; a*=mix(1.,.55+.9*dn,(1.-smoothstep(220.,1200.,d))*mix(.16,.8,g)); }
 float sn=smoothstep(.62,.86,n.y+(t-.5)*.25)*uSnow; a=mix(a,mix(vec3(L),a,.45)*.9,uSnow*.7*g); a=mix(a,vec3(.72,.76,.82)*(.55+.6*sqrt(L)),sn*.86);
 a*=mix(1.,.72,uWet*step(.8,n.y)); float wt=waterAt(p); if(wt>0.){ vec3 wc=mix(vec3(dot(a,vec3(.33))),a,.6)*.35+vec3(.010,.017,.014); float wf=smoothstep(4000.,14000.,d); ${IS_PIT ? 'float sea=0.;' : 'float sea=1.-step(.5,abs(waterLv(p.xz)));'} wc=mix(mix(wc,vec3(.024,.036,.036),wf),vec3(.0085,.0215,.031)+min(a,vec3(.3))*.012,sea); a=mix(a,wc,wt*max(mix(.9,1.,wf),sea)); } if(uTw>0.&&uNight<=0.){ float tl=max(dot(a,vec3(.3,.6,.1)),.003); a=mix(a,a*(.115*pow(tl/.115,.55)/tl)*vec3(.88,1.05,1.),uTw); }   // alacakaranlıkta da karşıtlık azalır
 if(uNight>0.){ float ml=max(dot(n,uMo.xyz),0.); // Göz karanlıkta az karşıtlık görür. Hava fotoğrafına gündüzden işlenmiş gölgeler ve parça sınırları da bu sayede kaybolur
  float nl=max(dot(a,vec3(.3,.6,.1)),.003); vec3 ac=a*(.105*pow(nl/.105,.52)/nl), am=mix(vec3(dot(ac,vec3(.3,.6,.1))),ac,.5); a=(am*(vec3(.034,.039,.050)+uGl+vec3(.042,.056,.084)*uMo.w*(.25+.75*ml))+city(p,n,ac,g,L,d)+(uLi+uSt>0.&&d<900.?own(p,mix(flatN(uv,p),vec3(0.,1.,0.),d<160.?smoothstep(.55,.9,n.y)*.6:0.),mix(ac,a,.6)):vec3(0.)))*uNight; } o=vec4(a,c.a); }`, { attributes: EffectAttribute.DEPTH, uniforms: new Map([...uniformsCam(), ['uAut', new Uniform(0)], ['uSnow', new Uniform(0)], ['uWet', new Uniform(0)], ['uNight', new Uniform(0)], ['uTw', new Uniform(0)], ['uRd', new Uniform(0)], ['uLi', new Uniform(0)], ['uSt', new Uniform(0)], ['uWn', new Uniform(0)], ['uPL', new Uniform(null)], ['uDN', new Uniform(null)], ['uPC', new Uniform(new Vector3(0, 0, 1))], ['uLp', new Uniform(new Vector3())], ['uLd', new Uniform(new Vector3(0, -1, 0))], ['uSp', new Uniform(new Vector3())], ['uGl', new Uniform(new Vector3())], ['uMo', new Uniform(new Vector4(0, 1, 0, 0))], ['uMask', new Uniform(null)], ['uHas', new Uniform(0)], ...maskU(), ...(IS_PIT ? [] : [['uCt', new Uniform(Array.from({ length: 8 }, () => new Vector4(0, 0, 0, 1e3)))], ['uAp', new Uniform(Array.from({ length: 10 }, () => new Vector3(1e7, 1e7, 1)))]])]) });
  }
}
// Görüş mesafesi: METAR görüşüne göre katmanlı pus
class HazeEffect extends Effect {
  constructor() {
    super('Haze', `${headGLSL} uniform float uB,uTop,uGnd,uNt,uWb,uIn; uniform vec3 uCol,uInC,uGP,uMD; uniform vec4 uNS; uniform sampler2D uAz; ${depthGLSL}
float hz1(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float nz1(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(hz1(i),hz1(i+vec3(1,0,0)),f.x),mix(hz1(i+vec3(0,1,0)),hz1(i+vec3(1,1,0)),f.x),f.y),mix(mix(hz1(i+vec3(0,0,1)),hz1(i+vec3(1,0,1)),f.x),mix(hz1(i+vec3(0,1,1)),hz1(i+vec3(1,1,1)),f.x),f.y),f.z); }
// Gece göğü: ufka doğru açılan lacivert, yönüne göre şehir parıltısı, ay ışığı ve karanlık yerlerde Samanyolu
vec3 nsky(vec3 d,float mw){ float e=max(d.y,0.), az=texture2D(uAz,vec2(atan(d.x,-d.z)/6.2831853+.5/64.,.5)).r; vec3 c=mix(vec3(.0042,.0064,.0135),vec3(.0165,.0215,.0325),exp(-e*4.2)); c*=1.+uNS.z*1.5; c+=uNS.z*vec3(.030,.036,.046)*(.25*pow(max(dot(d,uMD),0.),24.)+.5*pow(max(dot(d,uMD),0.),400.));
 c+=uNS.y*vec3(.050,.038,.031)*(.16+.84*exp(-e*3.2)); c+=az*(vec3(.46,.28,.15)*exp(-e*15.)*1.1+vec3(.34,.225,.15)*exp(-e*4.6)*.6); if(mw>0.&&d.y>.03){ float g=dot(d,uGP); float b=exp(-g*g*38.)*(.45+1.1*nz1(d*7.)*nz1(d*19.+3.))-exp(-g*g*420.)*.35*nz1(d*13.+9.); c+=vec3(.020,.021,.025)*max(b,0.)*mw*smoothstep(.03,.35,d.y); } return c*uNS.x; }
void mainImage(const in vec4 c,const in vec2 uv,const in float depth,out vec4 o){
 vec2 n=(uv*2.-1.)*uTan; vec3 r=uR*n.x+uUp*n.y+uF; float k=length(r); vec3 dir=r/k; float z=vDist(depth); float D=min(z*k,60000.); vec3 b=c.rgb; if(uNt>0.&&z>uFar*.95){ float l=dot(b,vec3(.3,.55,.15)); b=mix(b,l*vec3(.62,.78,1.2),uNt); } if(z<uFar*.95) b*=mix(vec3(1.),vec3(1.28,1.02,.74),uWb); vec3 hc=uCol; if(uNS.x>0.){ if(z>uFar*.95) b+=nsky(dir,uNS.w); hc+=nsky(dir,0.); }
 float H=uTop, y0=max(uCam.y-uGnd,0.), dy=dir.y; float e0=exp(-y0/H); float q=dy*D/H; float I=abs(q)<1e-4?D*e0:e0*D*(1.-exp(-clamp(q,-60.,60.)))/q;
 float f=1.-exp(-uB*max(I,0.)); b=mix(b,hc,clamp(f,0.,1.)); if(uIn>0.) b=mix(b,uInC*(1.+.18*dir.y),1.-exp(-uIn*z*k)); o=vec4(b,c.a); }`, { attributes: EffectAttribute.DEPTH, uniforms: new Map([...uniformsCam(), ['uNt', new Uniform(0)], ['uWb', new Uniform(0)], ['uIn', new Uniform(0)], ['uInC', new Uniform(new Color())], ['uB', new Uniform(0)], ['uTop', new Uniform(900)], ['uGnd', new Uniform(300)], ['uCol', new Uniform(new Color())], ['uNS', new Uniform(new Vector4())], ['uAz', new Uniform(null)], ['uMD', new Uniform(new Vector3(0, 1, 0))], ['uGP', new Uniform(new Vector3(0, 1, 0))]]) });
  }
}
// Gece ışıkları: yakın şehirler, nüfusa göre parlaklık ve yayılım
const townList = () => IS_PIT ? [] : CITIES.filter((c) => distLL(REGION.lat, REGION.lon, c[2], c[3]) < 170000).slice(0, 400).map((c) => { const p = llToWorld(c[2], c[3], 0), k = c[4] / 3e5; return { x: p.x, z: p.z, w: clamp(.42 * k ** .22, .16, .72), r: clamp(5600 * k ** .42, 1300, 21000) }; });
const fieldList = () => IS_PIT ? [] : Object.keys(AIRPORTS).map((k) => { const p = apPos(k); return { x: p.x, z: p.z, r: clamp((NEAR.find((n) => n.a.id === k)?.a.len || 1000) * .5, 550, 2100) }; });
let TOWNS = townList(), FIELDS = fieldList();
const LUMP = 15; const TOPY = IS_PIT ? 4000 : 9500;
export const QUALITY = {
  low: { name: 'Low', scale: .67, cap: 1.25, err: 24, shadow: 1024, tq: .8 },
  medium: { name: 'Medium', scale: .8, cap: 1.5, err: 12, shadow: 2048, tq: 1.2, ss: 1, bloom: true },
  high: { name: 'High', scale: .95, cap: 2, err: 8, shadow: 2048, tq: 1.4, ss: 1, bloom: true },
  ultra: { name: 'Ultra', scale: 1.15, cap: 2, err: 5, shadow: 4096, tq: 1.6, ss: 1, bloom: true },
};
if (MOB) { Object.assign(QUALITY.low, { scale: .6, cap: 1.5, err: 28, shadow: 512, tq: .5 }); Object.assign(QUALITY.medium, { scale: .67, cap: 2, err: 18, shadow: 1024, tq: .7, bloom: false }); Object.assign(QUALITY.high, { scale: .8, cap: 2, err: 13, shadow: 1024, tq: .9 }); delete QUALITY.ultra; }
// Harita parçaları arasındaki ince yarıklardan gökyüzü görünmesin diye deniz düzeyinin altında duran koyu yüzey. Dünya eğrisini izler, uzakta daha da alçalır.
function underlay(scene) {
  const R = [0], P = [], I = [], N = 72; for (let r = 300; r < 260000; r *= 1.13) R.push(r); R.forEach((r) => { for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; P.push(Math.cos(a) * r, -r * .004, Math.sin(a) * r); } }); for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N, c = a + N, d = b + N; I.push(a, b, c, b, d, c); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
  const m = new ShaderMaterial({ side: DoubleSide, uniforms: { uO: { value: new Vector2() } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec2 uO; void main(){ vec3 p=position; p.y-=(dot(p.xz,p.xz)+2.*dot(p.xz,uO))/12742000.; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
void main(){ 
#include <logdepthbuf_fragment>
 gl_FragColor=vec4(.03,.045,.045,1.); }` });
  const o = new Mesh(g, m); o.frustumCulled = false; o.renderOrder = 50; scene.add(o); return o;
}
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
    
    this.blob = this.makeBlob(); this.scene.add(this.blob); this.trees = new Trees(Math.min(4, r.capabilities.getMaxAnisotropy())); this.trees.setQ(q); this.scene.add(this.trees.group);
    this.ray = new Raycaster(); this.ray.firstHitOnly = true; this.gh = { x: 1e9, z: 1e9, msl: GND, t: 0 };
    this.time = 0; this.slopes = new Slopes(); this.lights = new CityLights(this.cam); this.lights.onRw = runwaysIn; this.airports = new Airports(Math.min(8, r.capabilities.getMaxAnisotropy()), this.lights.rw); this.scene.add(this.airports.group); this.lights.scene.add(this.airports.points); this.moonWorld = new Vector3(0, 1, 0); this.moonUp = 0; this.setupPost(); this.map = null; this.date = new Date();
  }
  blobJet() { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.filter = 'blur(5px)'; x.fillStyle = '#000'; x.translate(256, 256); const k = 12.4, P = (...a) => { x.beginPath(); a.forEach(([u, v], i) => i ? x.lineTo(u * k, v * k) : x.moveTo(u * k, v * k)); x.fill(); }; x.beginPath(); x.roundRect(-1.9 * k, -19.5 * k, 3.8 * k, 37 * k, 20); x.fill(); for (const s of [1, -1]) { P([s * 1.5, -5.5], [s * 17.3, 3.2], [s * 17.3, 4.6], [s * 6, 2.4], [s * 1.5, 2.6]); P([s * .4, 14.6], [s * 6.6, 18], [s * 6.6, 19.2], [s * .4, 18.6]); x.fillRect((s * 4.9 - 1) * k, -5.2 * k, 2 * k, 4.4 * k); } return new CanvasTexture(c); }
  makeBlob() { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.filter = 'blur(4px)'; x.fillStyle = '#000'; x.translate(128, 128); const k = 20; x.beginPath(); x.roundRect(-5.6 * k, -1.1 * k, 11.2 * k, 1.55 * k, 8); x.fill(); x.beginPath(); x.ellipse(0, .9 * k, .55 * k, 3.6 * k, 0, 0, 7); x.fill(); x.fillRect(-1.7 * k, 3.9 * k, 3.4 * k, .8 * k);
    const m = new Mesh(new PlaneGeometry(12.8, 12.8).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, opacity: .6, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 })); m.renderOrder = 3; m.visible = false; return m; }
  setupPost() {
    const q = this.q, cam = this.cam;
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: 0 });
    this.composer.autoRenderToScreen = true;
    const ap = this.ap = new AerialPerspectiveEffect(cam, { reconstructNormal: true, sunLight: true, skyLight: true, sky: true, albedoScale: .72, correctGeometricError: true }); treeLight(ap); this.relief?.dispose(); this.relief = new ReliefPass(MOB ? [1, 3] : this.qName === 'low' ? [1, 3, 7] : undefined); ap.uniforms.set('reliefBuffer', new Uniform(this.relief.texture)); ap.uniforms.set('reliefSun', new Uniform(this.sunWorld)); this.gn ||= { gnA: new Uniform(flatTex()), gnB: new Uniform(flatTex()), gcA: new Uniform(new Vector3(0, 0, 1)), gcB: new Uniform(new Vector3(0, 0, 1)), gaAB: new Uniform(new Vector4(1, 0, 1, 0)), gCam: new Uniform(new Vector3()), gRot: new Uniform(new Matrix3()) }; for (const k in this.gn) ap.uniforms.set(k, this.gn[k]); ap.shadowRadius = 3; ap.shadowSampleCount = 4; ap.worldToECEFMatrix.copy(worldToECEF);
    const cl = this.clouds = new CloudsEffect(cam); setupClouds(cl, this.qName); cl.worldToECEFMatrix.copy(worldToECEF); this.cshade ||= new CloudShade();
    cl.events.addEventListener('change', (e) => { if (!this.cloudsOn) return; if (e.property === 'atmosphereOverlay') ap.overlay = cl.atmosphereOverlay; if (e.property === 'atmosphereShadow') ap.shadow = cl.atmosphereShadow; if (e.property === 'atmosphereShadowLength') ap.shadowLength = cl.atmosphereShadowLength; });
    this.season = new SeasonEffect(); this.haze = new HazeEffect(); this.tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    this.composer.addPass(new RenderPass(this.scene, cam)); this.composer.addPass(new EffectPass(cam, this.season));
    this.composer.addPass(this.relief); this.cloudPass = new EffectPass(cam, cl); this.cloudPass.enabled = false; 
    this.lit = new EffectPass(cam, cl, ap); this.litNo = new EffectPass(cam, ap); this.composer.addPass(this.lit); this.composer.addPass(this.litNo); this.lit.enabled = false; this.composer.addPass(this.nightPass = new NightPass(this.lights)); this.nightPass.enabled = false;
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
  useMask() { const m = this.mk, F = this.mkF; for (const f of [this.water, this.season]) { const u = f.uniforms; if (F) { u.get('uFM').value = F.t; u.get('uFC').value.copy(F.c); u.get('uHF').value = 1; } u.get('uMA').value.set(Math.cos(m.a), Math.sin(m.a), F ? Math.cos(F.a || 0) : 1, F ? Math.sin(F.a || 0) : 0); u.get('uMask').value = m.t; u.get('uLT').value = m.L; u.get('uMC').value.copy(m.c); u.get('uTol').value = m.lakes ? 10 : 4; u.get('uHas').value = 1; } this.waterPass.enabled = true; }
  // Su maskesi, şehir ışıkları ve havaalanı lekeleri uçağın çevresini izler (Pittsburgh dışında)
  follow() {
    const p = this.cam.position, now = performance.now(); if (now - (this.fT || -1e9) < 900) return; this.fT = now; const u = this.season.uniforms, near = (L, k, f) => L.map((o) => [o, f(o, Math.hypot(o.x - p.x, o.z - p.z))]).sort((a, b) => b[1] - a[1]).slice(0, k);
    const ct = near(TOWNS, 8, (o, d) => o.w * o.r / (d + o.r)); u.get('uCt').value.forEach((v, i) => { const o = ct[i]?.[0]; o ? v.set(o.x, o.z, o.w, o.r) : v.set(0, 0, 0, 1e3); }); const af = near(FIELDS, 10, (o, d) => -d); u.get('uAp').value.forEach((v, i) => { const o = af[i]?.[0]; o ? v.set(o.x, o.z, o.r) : v.set(1e7, 1e7, 1); });
    const fc = this.mkF?.c; if (this.mk && !this.mfBusy && now > (this.mfT || 0) && (!fc || this.mkF.old || Math.hypot(fc.x - p.x, fc.y - p.z) > 70000)) { this.mfBusy = true; const ep = this.epoch; waterFar(Math.round(p.x / 40000) * 40000, Math.round(p.z / 40000) * 40000).then((m) => { if (ep !== this.epoch) { m.t.dispose(); return; } const o = this.mkF; this.mkF = m; this.useMask(); o?.t.dispose(); }, (e) => { this.mfT = performance.now() + 60000; console.warn('Could not load distant water mask:', e.message); }).finally(() => { this.mfBusy = false; }); }
    const c = this.mk?.c, far = !c || this.mk.old || Math.hypot(c.x - p.x, c.y - p.z) > 24000; if (far && !this.mkBusy && now > (this.mkT || 0)) { this.mkBusy = true; const g = 16000, ep = this.epoch; waterAround(Math.round(p.x / g) * g, Math.round(p.z / g) * g, this.renderer.capabilities.getMaxAnisotropy()).then((m) => { if (ep !== this.epoch) { m.t.dispose(); m.L.dispose(); return; } const o = this.mk; this.mk = m; m.use(); this.useMask(); o?.t.dispose(); o?.L.dispose(); }, (e) => { this.mkT = performance.now() + 30000; console.warn('Could not load water mask:', e.message); }).finally(() => { this.mkBusy = false; }); }
  }
  // Görüntü kalitesini uçuşu bozmadan değiştirir
  setQuality(k) {
    if (!QUALITY[k] || k === this.qName) return; this.q = QUALITY[k]; this.qName = k; const old = this.composer, sm = this.sun.shadow; sm.mapSize.set(this.q.shadow, this.q.shadow); sm.map?.dispose(); sm.map = null; sm.needsUpdate = true;
    for (const e of [this.season, this.water]) { e.uniforms.get('uMask').value = null; if (!IS_PIT) { e.uniforms.get('uLT').value = null; e.uniforms.get('uFM').value = null; } } this.fT = 0; this.trees.setQ(k); this.bloom = null; this.night = undefined; this.setupPost(); old.dispose(); if (this.weather) this.setWeather(this.weather, this.date, this.seasonSel); this.resize(this.w, this.h);
  }
  setMap(kind, key) {
    this.tiles?.dispose(); if (this.tiles) this.scene.remove(this.tiles.group); this.tiles = null; if (this.fb) this.scene.remove(this.fb.group); this.fb = null; this.map = kind; this.mapError = null; this.mapReady = false; this.gh.x = 1e9;
    if (kind === 'google' || kind === 'ion') {
      const t = this.tiles = new TilesRenderer(); t.autoDisableRendererCulling = false;
      t.registerPlugin(kind === 'ion' ? new CesiumIonAuthPlugin({ apiToken: key, assetId: '2275207', autoRefreshToken: true }) : new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }));
      t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: new DRACOLoader().setDecoderPath('./draco/').setWorkerLimit(MOB ? 3 : clamp(Math.round((navigator.hardwareConcurrency || 4) * .7), 4, 11)) })); t.registerPlugin(new TileCompressionPlugin({ disableMipmaps: false })); const dm = navigator.deviceMemory || 4, B = this.budget = MOB ? 0 : dm >= 32 ? 4.6e9 : dm >= 16 ? 3.2e9 : dm >= 8 ? 1.6e9 : .7e9; t.registerPlugin(new UnloadTilesPlugin({ delay: MOB ? 1500 : 6000, bytesTarget: MOB ? 0 : B * 1.1 + 4e8 }));
      this.flats = null;
      t.group.matrixAutoUpdate = false; t.group.matrix.copy(ecefToWorld); t.group.matrixWorldNeedsUpdate = true;
      t.errorTarget = this.q.err; if (MOB) { t.lruCache.maxBytesSize = 3.6e8; t.lruCache.minBytesSize = 2.4e8; t.lruCache.maxSize = 4000; t.lruCache.minSize = 2500; } else { t.lruCache.maxBytesSize = B * 1.1 + 9e8; t.lruCache.minBytesSize = B * 1.1 + 4e8; t.lruCache.maxSize = 30000; t.lruCache.minSize = 26000; } { const M = t.lruCache, f = M.unloadPriorityCallback; M.unloadPriorityCallback = (a, b) => (!a.keep !== !b.keep ? (a.keep ? -1 : 1) : f(a, b)); } const an = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); t.downloadQueue.maxJobsPerOrigin = MOB ? 12 : 32; t.parseQueue.maxJobs = 6; t.maxDepth = Infinity;
      this.tcam = new PerspectiveCamera(); this.tq = null; t.setCamera(this.tcam); this.ahead = new Ahead(t); this.sweep = new Sweep(t); this.tMs = 0; t.addEventListener('load-error', (e) => { if (!this.mapReady) { this.mapError = e.error?.message || 'Could not load map'; } }); this.upq = []; t.addEventListener('load-model', ({ scene, tile }) => { scene?.traverse((o) => { const m = o.material?.map; if (m) { if (tile?.priority === 3 || this.settling) this.upq.push([tile, o.material]); m.anisotropy = an; if (o.material.isMeshBasicMaterial) sharpMap(o.material); if (!m.generateMipmaps && !m.isCompressedTexture && !m.mipmaps?.length) m.generateMipmaps = true; if (m.minFilter === LinearFilter) m.minFilter = LinearMipMapLinearFilter; m.needsUpdate = true; } }); this.mapReady = true; this.mapError = null; });
      this.flats = new Flats(t); this.flatN(this.cam.position, 99); this.scene.add(t.group);
    } else { this.flats = null; this.fb = new FallbackTerrain(this.renderer); this.fb.maxZ = 16; this.scene.add(this.fb.group); this.mapReady = true; }
  }
  // Pist altını düzleştiren yüzeyler: yalnızca yakındakiler, her seferinde n tane
  flatN(p, n = 1) { const F = this.flats; if (!F) return; for (const s of strips) { if (n <= 0) break; const id = s.ap + s.names[0]; if (F.has.has(id) || Math.hypot(p.x - (s.A.x + s.B.x) / 2, p.z - (s.A.z + s.B.z) / 2) > 26000) continue; F.add(id, s, this.airports.surface(s)); n--; } }
  // Orijin taşındı (uzun uçuş). f: { M: eski→yeni dönüşüm, p(x, z), a }. Harita, atmosfer ve maskeler yeni eksene geçirilir.
  rebase(f) {
    this.epoch = (this.epoch || 0) + 1; for (const e of [this.ap, this.clouds, this.sun, this.sky]) e.worldToECEFMatrix.copy(worldToECEF); if (this.tiles) { this.tiles.group.matrix.copy(ecefToWorld); this.tiles.group.updateMatrixWorld(true); } else if (this.fb) { const o = this.fb.group; this.scene.remove(o); this.fb = new FallbackTerrain(this.renderer); this.fb.maxZ = 16; this.scene.add(this.fb.group); }
    if (this.mk) { turn(this.mk, f); this.mk.old = true; MASK.x = this.mk.c.x; MASK.z = this.mk.c.y; MASK.a = this.mk.a; } if (this.mkF) { turn(this.mkF, f); this.mkF.old = true; } if (this.mk) this.useMask(); this.slopes.move(f); this.lights.rebase(f); this.airports.clear(); TOWNS = townList(); FIELDS = fieldList(); this.fT = 0; this.gh.x = 1e9; this.gh.smooth = null; this.taau.cut(f); this.tq = null; this.trees.clear(); this.sunUpdate(); this.envKey = '';
  }
  // Uçuş sürerken güneş ve ay da ilerler
  clock(ms) { this.date = new Date(+this.date + ms); if (Math.abs(this.date - (this.sunD || 0)) > 20000) { this.sunD = +this.date; this.sunUpdate(); } }
  setWeather(w, date, season) {
    this.seasonSel = season;
    this.weather = w; this.date = date; const cl = this.clouds, base = GND;
    const cov = this.cov = setLayers(cl, w, base); driftClouds(cl, w);
    this.cloudsOn = cov > 0 && this.cloudsWanted !== false; this.lit.enabled = this.cloudsOn; this.litNo.enabled = !this.cloudsOn;
    if (!this.cloudsOn) { this.ap.overlay = null; this.ap.shadow = null; this.ap.shadowLength = null; } else { this.ap.overlay = cl.atmosphereOverlay; this.ap.shadow = cl.atmosphereShadow; }
    const v = w.visSm * 1609.34; this.beta = w.visSm >= 10 ? .000018 : 3.0 / v; this.hazeTop = w.visSm < 3 && !w.precip ? 130 : 1100;
    const lat = Math.abs(LAT0), m = (date.getMonth() + date.getDate() / 31 + (LAT0 < 0 ? 6 : 0)) % 12; const S = this.season.uniforms;
    let aut = 0, snow = 0; if (season === 'auto') { aut = smooth(8.7, 9.5, m) * (1 - smooth(10.4, 11, m)) * smooth(33, 39, lat); snow = 0; } else if (season === 'sonbahar') aut = lat > 30 ? 1 : .2; else if (season === 'kis') snow = lat > 38 ? .95 : 0; if (w.precip === 'snow') snow = Math.max(snow, .85);
    S.get('uAut').value = aut; S.get('uSnow').value = snow; S.get('uWet').value = w.precip === 'rain' ? 1 : 0; this.sunUpdate();
  }
  sunUpdate() {
    getSunDirectionECEF(this.date, this.sunDir); getMoonDirectionECEF(this.date, this.moonDir); for (const e of [this.ap, this.clouds, this.sun, this.sky]) e.sunDirection.copy(this.sunDir); this.ap.moonDirection.copy(this.moonDir);
    const E = ecefToWorld.elements, s = this.sunDir; const W = (v, t) => t.set(E[0] * v.x + E[4] * v.y + E[8] * v.z, E[1] * v.x + E[5] * v.y + E[9] * v.z, E[2] * v.x + E[6] * v.y + E[10] * v.z).normalize(); W(s, this.sunWorld); W(this.moonDir, this.moonWorld); this.moonUp = smooth(-.02, .25, this.moonWorld.y) * clamp((1 - this.sunWorld.dot(this.moonWorld)) / 2, 0, 1) ** 1.4; W(new Vector3(-.8676, -.1981, .4560).applyMatrix4(getECIToECEFRotationMatrix(this.date)), this.galPole ||= new Vector3());
    const el = Math.asin(clamp(this.sunWorld.y, -1, 1)) * 57.2958; this.sunEl = el;
    this.expT = el > 25 ? lerp(10, 6.2, smooth(25, 65, el)) : el > 5 ? lerp(15, 10, (el - 5) / 20) : el > -2 ? lerp(42, 15, (el + 2) / 7) : el > -8 ? lerp(420, 42, (el + 8) / 6) : 700; const nt = el < -5; if (nt !== this.night) { this.night = nt; this.ap.sunLight = this.ap.skyLight = !nt; this.clouds.resolution.scale = this.clouds.baseS * (nt ? .72 : 1); } this.exposure ||= this.expT;
  }
  // İç çözünürlük: dünya bu ölçekte çizilir. Kokpit, göstergeler ve son görüntü her zaman ekran çözünürlüğündedir.
  get scale() { return this.res === 'net' ? Math.max(1, this.q.scale) : this.res === 'hiz' ? .5 : clamp(this.q.scale * (this.dyn || 1), .5, 1.25); }
  resize(w, h) {
    this.w = w; this.h = h; const r = this.renderer, pr = this.pr = Math.min(window.devicePixelRatio || 1, this.q.cap), s = this.scale; if (r.getPixelRatio() !== pr) r.setPixelRatio(pr); const z = r.getSize(new Vector2()); if (z.x !== w || z.y !== h) r.setSize(w, h, false);
    const iw = Math.max(16, Math.round(w * pr * s)), ih = Math.max(16, Math.round(h * pr * s)), gd = r.getDrawingBufferSize; r.getDrawingBufferSize = (v) => v.set(iw, ih); try { this.composer.setSize(w, h, false); } finally { r.getDrawingBufferSize = gd; } this.taau.setNative(w * pr, h * pr); this.inner = [iw, ih]; mip.value = Math.max(-1.2, Math.min(0, Math.log2(s)) - .35);
    for (const c of [this.cam, this.ncam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }
  setPose(pos, quat, fov) { for (const c of [this.cam, this.ncam]) { c.position.copy(pos); c.quaternion.copy(quat); if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); } } }
  // Zemin yüksekliği (MSL m). Pistte kesin değer, dışarıda karo veya yükseklik verisi.
  ground(x, z, force) {
    const rw = runwayMsl(x, z); if (rw !== null) { this.gh.valid = true; return rw; }
    if (this.fb) { const h = this.fb.height(x, z); if (h !== null) this.gh.msl = h; else if (performance.now() - (this.gh.ask || -1e9) > 700) { this.gh.ask = performance.now(); const l = worldToLL({ x, y: 0, z }); elevPoint(l.lat, l.lon, 10).then((m) => { if (this.fb && this.fb.height(x, z) === null) this.gh.msl = m; }, () => {}); } return this.gh.msl; }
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
    this.season.uniforms.get('uNight').value = this.night ? 1 / this.exposure : 0; this.season.uniforms.get('uTw').value = smooth(1, -4, this.sunEl);
    const H = this.haze.uniforms; H.get('uB').value = this.beta * (this.cov > .7 ? lerp(.12, 1, ov) : 1); H.get('uNt').value = .8 * (1 - smooth(-9, -5, this.sunEl)); const ci = this.cshade, day = smooth(-7, 5, this.sunEl), ib = lerp(.012, .42, day) * lerp(.65, 1.25, ci.hf) / this.exposure; H.get('uIn').value = ci.in > .004 ? Math.min(.05, ci.in * .6) : 0; H.get('uInC').value.setRGB(ib * lerp(1.12, 1, smooth(3, 20, this.sunEl)), ib, ib * lerp(.86, 1.04, smooth(3, 20, this.sunEl))); H.get('uWb').value = this.cloudsOn && !this.night ? ov * (this.cov >= 1 ? 1 : .65) : 0; this.clouds.cloudsPass.currentMaterial.uniforms.uGain.value = lerp(this.cov > .7 ? 1.25 : 1.8, .2, 1 - smooth(-7, -1, this.sunEl)); H.get('uTop').value = this.hazeTop; H.get('uGnd').value = GND - (this.hazeTop < 200 ? 36 : 91); const sc = this.sky.sh.coefficients[0], sl = this.sun.color, am = (sc.x + sc.y + sc.z) / 3 * (this.cockpit ? .75 : .05) + (this.sunEl < -1 ? (this.cockpit ? 1.6 - .5 * (this.nt || 0) : .5 - .44 * (this.nt || 0)) / this.exposure : 0); this.amb.color.setRGB(am * 1.08, am, am * .88); H.get('uCol').value.setRGB(sc.x * .30 + sl.r * .045 * shade, sc.y * .30 + sl.g * .045 * shade, sc.z * .30 + sl.b * .045 * shade); if (ov > 0) { const c = H.get('uCol').value, l = c.r * .3 + c.g * .55 + c.b * .15; c.setRGB(lerp(c.r, l * .97, ov * .7), lerp(c.g, l, ov * .7), lerp(c.b, l * 1.06, ov * .7)); }
    this.nightStep(dt, H, ov);
    this.airports.update(cam.position); if (this.flats && (this.flK = (this.flK || 0) + 1) % 20 === 0) this.flatN(cam.position, 1); if (!IS_PIT) this.follow();
    { const g = this.gn, L = this.slopes.L; this.slopes.update(cam.position); for (const [l, t, c] of [[L[0], g.gnA, g.gcA], [L[1], g.gnB, g.gcB]]) if (l.m) { t.value = l.m.t; c.value.copy(l.m.c); } const a = L[0].m?.a || 0, b = L[1].m?.a || 0; g.gaAB.value.set(Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)); g.gCam.value.copy(cam.position); g.gRot.value.setFromMatrix4(cam.matrixWorld); }
    if (this.tiles) { this.tileStep(cam); const u = this.under0 ||= underlay(this.scene), g = this.gh.msl ?? 0; u.position.set(cam.position.x, (g < -5 ? g - 150 : -12) - mslOf({ x: cam.position.x, y: 0, z: cam.position.z }), cam.position.z); u.material.uniforms.uO.value.set(cam.position.x, cam.position.z); u.visible = true; } else if (this.under0) this.under0.visible = false; this.fb?.update(cam.position, this.q.tq);
    const W = this.water.uniforms, co = this.sky.sh.coefficients; if (this.waterPass.enabled) { this.sky.sh.coefficients.forEach((v, i) => W.get('uSH').value[i].copy(v)); W.get('uSun').value.copy(this.sunWorld); W.get('uSunE').value.set(sl.r, sl.g, sl.b).multiplyScalar(shade * (this.cov > .7 ? .1 : 1)); const hc = H.get('uCol').value; { const q = this.nHz || hc; W.get('uHz').value.set(q.r, q.g, q.b); } W.get('uT').value = this.time % 3600; W.get('uWind').value = Math.min(30, this.weather?.wind || 0); W.get('uPV').value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); }
    if (this.bloom) this.bloom.luminanceMaterial.threshold = (this.night ? 1.25 : 1.15) / this.exposure, this.bloom.intensity = this.night ? .34 : .55;
    const ek = Math.round(this.sunEl * 2) + '/' + this.cov.toFixed(1) + '/' + Math.round(ov * 3) + '/' + (co[0].x > 0) + '/' + Math.round(Math.log2(this.exposure)) + (this.night ? '/' + Math.round(this.lights.density(cam.position) * 4) + '/' + Math.round((this.nAvg || 0) * 12) : ''); if (ek !== this.envKey && (co[0].lengthSq() > 0 || this.night)) { this.envKey = ek; this.makeEnv(co, sl, shade); }
    r.toneMapping = NoToneMapping; r.autoClear = true; r.shadowMap.autoUpdate = false; this.trees.update(cam.position, mslOf(cam.position), this.gh.msl, this.tiles && this.mapReady ? (x, z) => this.probe(x, z) : null, this.sunWorld); this.taau.begin(cam, e, tan); this.relief.begin(cam, tan, this.sunWorld); for (const fx of [this.season, this.haze, this.water]) fx.uniforms.get('uJ').value.copy(this.taau.jit); this.composer.render(dt); this.taau.end(cam);
    const si = this.sky.intensity; if (this.env) this.sky.intensity = 0; r.setRenderTarget(null); r.autoClear = false; r.clearDepth(); r.toneMapping = CustomToneMapping; nearMats(this.near); this.nightNear(ov); this.shadowTick(r); r.render(this.near, this.ncam); this.shadowSave(r); this.sky.intensity = si;
  }
  // Gece göğü, şehir parıltısı ve sokak ışıkları (gündüz kapalı)
  nightStep(dt, H, ov) {
    const L = this.lights; L.update(dt, this); this.nightPass.enabled = L.on || this.airports.live.size > 0; const n = this.nt = smooth(-4, -9, this.sunEl), u = this.season.uniforms; if (L.on) { u.get('uRd').value = L.pc.z > 2 ? 1 : 0; u.get('uWn').value = this.tiles ? 1 : 0; u.get('uPL').value = L.pt; u.get('uDN').value = L.dt; u.get('uPC').value.copy(L.pc); u.get('uMo').value.set(this.moonWorld.x, this.moonWorld.y, this.moonWorld.z, this.moonUp * (1 - .8 * ov)); }
    H.get('uNS').value.set(n / this.exposure * .46, (L.up || 0) * lerp(1, 1.5, ov), this.moonUp * (1 - .85 * ov), clamp(1 - (L.up || 0) * 1.6 - this.moonUp * .7, 0, 1) * (1 - ov)); H.get('uMD').value.copy(this.moonWorld); if (this.galPole) H.get('uGP').value.copy(this.galPole);
    if (n > 0) { H.get('uB').value = Math.max(H.get('uB').value, .000045); { const a = this.nAvg || 0, g = L.up || 0; u.get('uGl').value.set(.034 * g + .050 * a, .026 * g + .035 * a, .019 * g + .023 * a); } if (!this.azT) { this.azT = new DataTexture(new Uint8Array(64), 64, 1, RedFormat); this.azT.wrapS = RepeatWrapping; this.azT.wrapT = ClampToEdgeWrapping; this.azT.minFilter = this.azT.magFilter = LinearFilter; H.get('uAz').value = this.azT; } if (L.dirty) { L.dirty = false; for (let i = 0; i < 64; i++) this.azT.image.data[i] = Math.min(255, L.az[i] * 220); this.azT.needsUpdate = true; } H.get('uAz').value = this.azT; }
    // Suya ve uçağa yansıyan ufuk rengi
    if (n > 0) { let a = 0; for (const v of L.az) a += v / 64; const k = n / this.exposure, c = H.get('uCol').value; this.nAvg = a; if (this.waterPass.enabled) (this.nHz ||= new Color()).setRGB(c.r + k * (.012 + a * .20), c.g + k * (.016 + a * .125), c.b + k * (.025 + a * .07)); } else this.nHz = null;
    const A = this.air, on = this.night && A; u.get('uLi').value = on && A.land ? A.landI : 0; u.get('uSt').value = on ? A.flash : 0; if (on) { const M = A.model.matrixWorld; u.get('uLp').value.copy(A.landP).applyMatrix4(M); u.get('uLd').value.copy(A.landD).transformDirection(M); u.get('uSp').value.copy(A.landP).applyMatrix4(M); }
  }
  // Uçağın gece ışığı: ay (yoksa zayıf gök ışığı) gölge düşürür, seyir ışıkları gövdeye vurur
  nightNear(ov) {
    const n = this.nt || 0, A = this.air; NL.uNO.value = this.night && A ? 1 : 0; if (n > 0) { const s = this.sun, m = this.moonWorld, up = m.y > .15 && this.moonUp > .12, d = (this._md ||= new Vector3()); up ? d.copy(m) : d.set(-.42, .72, .55).normalize(); s.position.copy(s.target.position).addScaledVector(d, 40); s.updateMatrixWorld(); s.color.setRGB(.70, .82, 1); s.intensity = n * (up ? .16 + .42 * this.moonUp : .17) * (1 - .6 * ov) / this.exposure; }
    if (NL.uNO.value) { const M = A.model.matrixWorld, V = this.ncam.matrixWorldInverse, k = 1 / this.exposure; A.nl.forEach((l, i) => { NL.uNP.value[i].copy(l.p).applyMatrix4(M).applyMatrix4(V); NL.uNC.value[i].copy(l.c).multiplyScalar(l.v * k); }); }
  }
  // Uçağın gölge haritası her dört karede bir çizilir; aradaki karelerde uçakla birlikte taşınır
  shadowTick(r) { const m = this.body?.matrixWorld, sh = this.sun.shadow; this.shN = ((this.shN ?? 3) + 1) % 4; const on = !m || this.shN === 0 || !this.shB || !sh.map; r.shadowMap.autoUpdate = on; this.shOn = on; if (!on) sh.matrix.copy(this.shB).multiply(this._sm ||= new Matrix4()).multiply(new Matrix4().copy(m).invert()); }
  shadowSave(r) { if (this.shOn && this.body) { (this.shB ||= new Matrix4()).copy(this.sun.shadow.matrix); (this._sm ||= new Matrix4()).copy(this.body.matrixWorld); } }
  // Uçağın gövdesine yansıyan ortam: gökyüzü, ufuk ve yer
  makeEnv(co, sl, shade) {
    const w = 64, h = 32, d = new Float32Array(w * h * 4), s = this.sunWorld, sky = this.sky.intensity, hz = this.haze.uniforms.get('uCol').value, up = Math.max(0, s.y), N = this.night ? .8 / this.exposure : 0, L = this.lights, dl = N ? L.density(this.cam.position) : 0;
    const Eg = ['x', 'y', 'z'].map((k, i) => (sl[['r', 'g', 'b'][i]] * shade * up + co[0][k] * .8862 * sky) / Math.PI * [.13, .135, .085][i]), hc = [hz.r, hz.g, hz.b];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const th = (y + .5) / h * Math.PI - Math.PI / 2, ph = ((x + .5) / w - .5) * 2 * Math.PI, dy = Math.sin(th), dx = Math.cos(ph) * Math.cos(th), dz = Math.sin(ph) * Math.cos(th), sd = Math.max(0, dx * s.x + dy * s.y + dz * s.z), i = (y * w + x) * 4;
      ['x', 'y', 'z'].forEach((k, j) => { const zen = Math.max(0, (co[0][k] * .2821 + .4886 * co[1][k] * dy)) * sky * 1.05, a = smooth(0, .45, dy), gl = sl[['r', 'g', 'b'][j]] * shade * .05 * sd ** 6; d[i + j] = (dy > 0 ? lerp(hc[j] * 1.15, zen, a) + gl : lerp(hc[j], Eg[j], smooth(0, .18, -dy))) ; }); d[i + 3] = 1;
      if (N) { const e = Math.abs(dy), a = L.az[(Math.round(Math.atan2(dx, -dz) / 6.2832 * 64) + 64) % 64], g = Math.exp(-e * 5) * a, gl = dy < 0 ? smooth(.02, .5, e) * (.018 + dl * (.05 + .22 * (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1 + 1) % 1)) : 0, sk = dy > 0 ? lerp(.036, .050, Math.exp(-e * 3)) * (1 + this.moonUp * 1.2) + (L.up || 0) * .03 : .014; d[i] += N * (sk * .72 + g * .42 + gl * 1.1); d[i + 1] += N * (sk * .88 + g * .27 + gl * .76); d[i + 2] += N * (sk * 1.3 + g * .16 + gl * .48); } }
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
    const t = this.tiles, c = this.tcam, now = performance.now(), q = this.tq, cu = this.tCost || 0, go = (ms) => { const b = performance.now(), end = this.sweep.step(ms); this.tMs += performance.now() - b; if (end) { this.ahead.stale(); this.tCost = lerp(cu, this.tMs, .15); this.tMs = 0; } };
    if (this.sweep.busy) return go(5);
    // Yavaş bilgisayarda tarama seyrekleşir, işlemci uçuşa ve harita açmaya kalır
    if (q && this.mapReady && (now - q.t < cu * (cu > 12 ? 5 : 3) || ((now - q.t < Math.max(50, cu * 6) || !q.n++) && q.q.angleTo(cam.quaternion) < .02 && Math.abs(q.f - cam.fov) < .3 && q.p.distanceToSquared(cam.position) < 1600))) return;
    this.tq = { n: 0, t: now, q: cam.quaternion.clone(), p: cam.position.clone(), f: cam.fov }; const f = Math.min(120, cam.fov + 4 + Math.min(5, cu * .12)), m = Math.tan(f * Math.PI / 360) / Math.tan(cam.fov * Math.PI / 360); c.position.copy(cam.position); c.quaternion.copy(cam.quaternion); c.fov = f; c.aspect = cam.aspect; c.near = cam.near; c.far = cam.far; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    t.setCamera(c); t.errorTarget = this.q.err * (this.scale < .55 ? 1.25 : 1); const k = Math.max(.8, Math.min(1, this.scale)) * m; t.setResolution(c, this.w * this.pr * k, this.h * this.pr * k); { const A = this.ahead; { const M = t.lruCache, over = M.cachedBytes > (M.minBytesSize + M.maxBytesSize) / 2; this.lim = clamp((this.lim ?? 1) + (over ? -.006 : M.cachedBytes < M.minBytesSize * .98 ? .0008 : 0), .1, 1); }      // bellek dolmaya başlarsa önce arkadaki ayrıntı azalır, öndeki değil
      if (!this.settling) A.all = lerp(A.all, MOB ? 0 : .5, .02); if (A.all > this.lim) A.all = this.lim; this.ahead.stopAt = this.settling ? this.stop : null; } this.ahead.update(this.aheadWanted === false ? null : this.motion || (this.stop && this.stopPose), cam, this.w * this.pr, this.h * this.pr, cu, this.ft);
    // Ufka yakın karolar çok yatık görünür; uzakta daha az ayrıntı istenir. Yüksekten bakınca bu sınır uzaklaşır.
    t.errorFalloff = t.errorTarget * 1.25; t.errorFalloffDensity = 1 / Math.max(11000, 4.5 * (mslOf(cam.position) - (this.gh.msl || 0))); go(this.settling || !this.mapReady ? 1e9 : 5);
  }
  // Uçuştan önceki yükleme: çevre her yönde tam ayrıntıyla, sonra kalkış yönündeki birkaç durak. Bitince null döner.
  preload(dt, S) {
    if (!this.tiles) { const p = this.loading; return p < 1 && (this.plT = (this.plT || 0) + dt) < 25 ? p : null; } const A = this.ahead, t = this.tiles, q = t.stats; this.pl ||= { i: 0, t: 0, idle: 0, all: 0, n: 0 }; const L = this.pl, now = performance.now(); dt = Math.min(1.5, (now - (L.at || now)) / 1000); L.at = now; L.t += dt; L.all += dt; if (!this.mapReady) return 0; A.all = 1;
    const busy = q.queued + q.downloading + t.parseQueue.items.length + t.parseQueue.currJobs + this.upq.length, P = S && this.plan?.length ? this.plan : null, STOP = S ? [[0, 0], [2500, 250], [7000, 700], [13000, 1300]] : [[0, 0]], n = P ? P.length + 1 : STOP.length; L.peak = Math.max(L.peak || 0, busy); L.idle = busy === 0 && !this.sweep.busy ? L.idle + dt : 0;
    if ((L.idle > (L.i ? .35 : .5) && L.t > (L.i ? .8 : 1.5)) || L.t > (L.i ? P ? 60 : 22 : 75)) {
      // Bellek payı dolduysa kalan duraklar uçarken yüklenir
      L.i++; L.t = L.idle = 0; L.peak = 0; if (L.i >= n || (P && t.lruCache.cachedBytes > this.budget)) { this.preloadEnd(); return null; }
      if (P) { A.all = .5; const g = geoid(P[L.i - 1].p[0].lat, P[L.i - 1].p[0].lon); A.obs = P[L.i - 1].p.map((o) => ({ p: llhToEcef(o.lat, o.lon, o.h + g), k: o.k })); this.tq = null; }
    } this.stop = !P && L.i && S ? STOP[L.i] : null; const f = L.peak ? 1 - busy / L.peak : 0, z = P ? 1 / (n + 1) * 2 : .55, v = L.i ? z + (L.i - 1 + f) * (1 - z) / (n - 1) : f * z; this.plN = L.i && P ? P[L.i - 1].name : ''; return (this.plV = Math.max(this.plV || 0, Math.min(.99, v)));
  }
  preloadStart(plan) { this.pl = null; this.plT = 0; this.plV = 0; this.stop = null; this.plan = MOB ? null : plan; if (this.tiles) { this.ahead.obs = null; for (const t of this.tiles.lruCache.itemSet.keys()) t.keep = false; } }
  preloadEnd() { this.pl = this.stop = this.plan = null; if (this.tiles) this.ahead.obs = null; }
  get loading() { return this.fb ? (this.fb.loaded < 12 ? this.fb.loaded / 12 : 1) : this.tiles ? (this.mapReady ? clamp(this.tiles.loadProgress ?? .5, 0, 1) : 0) : 0; }
  attributions() { const r = this.lights.on && this.lights.has ? ' · Night lights: © OpenStreetMap, OpenMapTiles, OpenFreeMap' : ''; return this.mapCredit() + r; }
  mapCredit() { if (!this.tiles) return (US ? 'Imagery: USGS The National Map' : 'Imagery: Sentinel-2 cloudless © EOX (Copernicus Sentinel 2020)') + ' · Elevation: Mapzen/AWS Terrain Tiles'; return (this.tiles.getAttributions() || []).map((a) => a.type === 'image' ? '' : a.value).filter(Boolean).join(' · '); }
}
