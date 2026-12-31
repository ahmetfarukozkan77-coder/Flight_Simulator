// Arazinin yumuşak yüzey yönü. 3B haritanın üçgenleri kabadır; ışık her üçgende ayrı hesaplanınca yamaçlarda keskin
// yamalar, karo birleşimlerinde kesik çizgiler çıkar. Burada yön düşük çözünürlükte derinlikten bulunur ve aynı yüzeyde
// kalan komşularla yumuşatılır. Köşe ve duvarlar (yönü çok farklı komşular) karıştırılmaz. Güneş payı (max(0, n·güneş))
// ayrıca yumuşatılır; yalnızca yön ortalansaydı alçak güneşte uzak tepeler olduğundan karanlık kalırdı.
// Doku: xy = kamera uzayında yön (z her zaman kameraya bakar), z = güneş payı, a = log2(uzaklık + 1)
import { Pass } from 'postprocessing';
import { HalfFloatType, LinearFilter, NoBlending, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
const vs = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }';
// Yumuşatma dünyada en çok ~240 m'ye uzanır; daha genişi uzak tepelerin ışık-gölge farkını silerdi
const mat = (name, uniforms, fragmentShader) => new ShaderMaterial({ name, blending: NoBlending, depthTest: false, depthWrite: false, vertexShader: vs, uniforms, fragmentShader: 'precision highp float; varying vec2 vUv; uniform vec2 uTan,uPx; ' + fragmentShader });
// Normalde iki yanın ortalaması; derinlik sıçramasında (birleşim yarığı, sırt) yalnızca yakın olan yan kullanılır
const PICK = 'vec3 pick(vec3 a,vec3 b){ float x=abs(a.z),y=abs(b.z),t=smoothstep(.45,.85,abs(a.z-b.z)/(x+y+1e-3)); return mix((a+b)*.5,x<y?a:b,t); }';
export class ReliefPass extends Pass {
  constructor(steps = [1, 2, 4, 7]) {
    super('Relief'); this.needsSwap = false; this.needsDepthTexture = true; this.steps = steps;
    this.T = [0, 1].map(() => { const t = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }); t.texture.generateMipmaps = false; return t; });
    this.tan = new Vector2(1, 1); this.px = new Vector2(1, 1); this.sun = new Vector3(0, 1, 0); const u = () => ({ uTan: { value: this.tan }, uPx: { value: this.px } });
    this.mN = mat('ReliefNormal', { ...u(), tD: { value: null }, uFar: { value: 4e5 }, uSun: { value: this.sun } }, `uniform highp sampler2D tD; uniform vec3 uSun; uniform float uFar; ${PICK}
float Z(vec2 u){ return exp2(texture2D(tD,u).r*log2(uFar+1.))-1.; } vec3 P(vec2 u){ return vec3((u*2.-1.)*uTan,1.)*Z(u); }
void main(){ float z=Z(vUv); if(z>uFar*.9){ gl_FragColor=vec4(0.,0.,1.,30.); return; } vec3 p=vec3((vUv*2.-1.)*uTan,1.)*z; vec2 x=vec2(uPx.x,0.),y=vec2(0.,uPx.y);
 vec3 n=cross(pick(P(vUv+x)-p,p-P(vUv-x)),pick(P(vUv+y)-p,p-P(vUv-y))); n.xy=-n.xy; n=normalize(n); gl_FragColor=vec4(n.xy,max(0.,dot(n,uSun)),log2(z+1.)); }`);
    this.mB = mat('ReliefBlur', { ...u(), tN: { value: null }, uS: { value: 1 }, uE: { value: 0 } }, `uniform sampler2D tN; uniform float uS,uE; vec3 N(vec4 t){ return vec3(t.xy,sqrt(max(0.,1.-dot(t.xy,t.xy)))); }
void main(){ vec4 c=texture2D(tN,vUv); if(c.a>25.){ gl_FragColor=c; return; } float z=exp2(c.a)-1.; vec3 p=vec3((vUv*2.-1.)*uTan,-1.)*z, n=N(c),s=n; float px=2.*uTan.y*uPx.y*uS,l=c.z,W=1.,R=max(240.,z*px/uS*2.5);
 for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; vec2 u=vUv+vec2(x,y)*uPx*uS; vec4 t=texture2D(tN,u); vec3 m=N(t); float k=exp2(t.a)-1.; vec3 q=vec3((u*2.-1.)*uTan,-1.)*k;
  float d=abs(dot(q-p,n))/(z*px); float w=(x==0||y==0?1.:.6)*exp(-d*d*.35-dot(q-p,q-p)/(R*R))*smoothstep(uE,uE+.3,dot(m,n)); s+=m*w; l+=t.z*w; W+=w; } gl_FragColor=vec4(normalize(s).xy,l/W,c.a); }`);
  }
  get texture() { return this.T[this.steps.length & 1].texture; }
  setDepthTexture(t) { this.mN.uniforms.tD.value = t; }
  getDepthTexture() { return this.mN.uniforms.tD.value; }
  setSize(w, h) { const a = Math.max(8, Math.round(w / 3)), b = Math.max(8, Math.round(h / 3)); this.px.set(1 / a, 1 / b); for (const t of this.T) t.setSize(a, b); }
  begin(cam, tan, sun) { this.sun.copy(sun).transformDirection(cam.matrixWorldInverse); this.tan.set(tan * cam.aspect, tan); this.mN.uniforms.uFar.value = cam.far; }
  render(r) {
    this.fullscreenMaterial = this.mN; r.setRenderTarget(this.T[0]); r.render(this.scene, this.camera); this.fullscreenMaterial = this.mB; const u = this.mB.uniforms;
    this.steps.forEach((s, i) => { u.tN.value = this.T[i & 1].texture; u.uS.value = s; u.uE.value = i ? .5 : .2; r.setRenderTarget(this.T[(i + 1) & 1]); r.render(this.scene, this.camera); });
  }
  dispose() { for (const t of this.T) t.dispose(); this.mN.dispose(); this.mB.dispose(); }
}
// Işık hesabına bağlama: yakında ve binalarda keskin yön, dağlarda ve alçak güneşte yumuşak yön kullanılır
export const RELIEF_HEAD = `uniform sampler2D reliefBuffer,gnA,gnB; uniform vec3 reliefSun,gcA,gcB; uniform vec4 gaAB; uniform vec3 gCam; uniform mat3 gRot;
vec4 gnAt(sampler2D t,vec3 c,vec2 a,vec2 xz){ vec2 q=(xz-c.xy)/max(c.z,1.), p=vec2(q.x*a.x+q.y*a.y,q.y*a.x-q.x*a.y)+.5, e=min(p,1.-p); float k=c.z>2.?smoothstep(0.,.04,min(e.x,e.y)):0.; vec2 n=texture(t,p).rg*2.-1.; n=vec2(n.x*a.x-n.y*a.y,n.y*a.x+n.x*a.y); return vec4(n.x,sqrt(max(.01,1.-dot(n,n))),n.y,k); }
vec3 rfAt(vec2 u){ float d=reverseLogDepth(readDepthValue(depthBuffer,u),cameraNear,cameraFar); return screenToView(u,d,getViewZ(d),projectionMatrix,inverseProjectionMatrix); }
${PICK}
`;
export const RELIEF = `{ vec2 e=1./resolution; vec3 n0=normalize(cross(pick(rfAt(uv+vec2(e.x,0.))-viewPosition,viewPosition-rfAt(uv-vec2(e.x,0.))),pick(rfAt(uv+vec2(0.,e.y))-viewPosition,viewPosition-rfAt(uv-vec2(0.,e.y)))));
 float wd=-viewPosition.z; vec4 rf=texture(reliefBuffer,uv); vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz, sv=(viewMatrix*vec4(reliefSun,0.)).xyz, ns=normalize(vec3(rf.xy,sqrt(max(1e-4,1.-dot(rf.xy,rf.xy))))); float low=1.-smoothstep(.2,.5,dot(sunDirection,normalize(positionECEF)));
 float same=1.-smoothstep(.06,.16,abs(rf.a-log2(wd+1.))); float k=same*max(low*smoothstep(1200.,3500.,wd),smoothstep(120.,450.,wd)*mix(.35,1.,1.-smoothstep(.9,.975,dot(ns,up)))); vec3 np=ns-sv*dot(ns,sv); np=np/max(length(np),1e-3); float sl=min(rf.z,.999); np=normalize(sv*sl+np*sqrt(1.-sl*sl)); viewNormal=normalize(mix(n0,mix(np,ns,step(sl,.0005)),k));
 // Orta ve uzak mesafede yer yüzeyi: karo ağı yerine yükseklik verisi
 vec3 gp=gCam+gRot*viewPosition; float gk=smoothstep(450.,1700.,wd); if(gk>0.){ vec4 a=gnAt(gnA,gcA,gaAB.xy,gp.xz),b=gnAt(gnB,gcB,gaAB.zw,gp.xz); a.a*=1.-smoothstep(9000.,15000.,wd); vec3 gn=mix(b.xyz,a.xyz,a.a); float has=max(a.a,b.a); vec3 wn=gRot*viewNormal; gk*=has*mix(smoothstep(.45,.75,wn.y),1.,smoothstep(5000.,12000.,wd)); viewNormal=normalize(mix(viewNormal,normalize(gn)*gRot,gk)); } }`;
