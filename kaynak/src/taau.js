// Zamansal yükseltme: dünya düşük çözünürlükte çizilir, önceki karelerle birleştirilip ekranın gerçek çözünürlüğüne çıkarılır.
// Dış sahne durağan olduğu için hareket, derinlik ve kamera konumundan kesin hesaplanır.
import { Pass } from 'postprocessing';
import { HalfFloatType, LinearFilter, Matrix4, NoBlending, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget } from 'three';
const vs = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }';
const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const YC = `vec3 enc(vec3 c){ c=sqrt(max(c,0.)); return vec3(dot(c,vec3(.25,.5,.25)),c.r-c.b,dot(c,vec3(-.25,.5,-.25))*2.); }
vec3 dec(vec3 y){ float t=y.x-y.z*.5; vec3 c=vec3(t+y.y*.5,y.x+y.z*.5,t-y.y*.5); c=max(c,0.); return c*c; }`;
export class TaauPass extends Pass {
  constructor() {
    super('Taau'); this.needsSwap = false; this.needsDepthTexture = true; this.n = 0; this.nat = new Vector2(1, 1); this.int = new Vector2(1, 1); this.jit = new Vector2(); this.H = [0, 1].map(() => { const t = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }); t.texture.generateMipmaps = false; return t; }); this.k = 0; this.reset = true;
    this.vp = new Matrix4(); this.pvp = new Matrix4(); this.pc = new Vector3();
    this.mat = new ShaderMaterial({ name: 'Taau', blending: NoBlending, depthTest: false, depthWrite: false, vertexShader: vs, uniforms: { tC: { value: null }, tD: { value: null }, tH: { value: null }, uI: { value: new Vector2() }, uN: { value: new Vector2() }, uJ: { value: new Vector2() }, uFar: { value: 1 }, uTan: { value: new Vector2() }, uR: { value: new Vector3() }, uUp: { value: new Vector3() }, uF: { value: new Vector3() }, uDC: { value: new Vector3() }, uPV: { value: new Matrix4() }, uReset: { value: 1 } },
      fragmentShader: `precision highp float; varying vec2 vUv; uniform highp sampler2D tD; uniform sampler2D tC,tH; uniform vec2 uI,uN,uJ,uTan; uniform float uFar,uReset; uniform vec3 uR,uUp,uF,uDC; uniform mat4 uPV; ${YC}
vec3 hist(vec2 uv){ vec2 p=uv*uN,c=floor(p-.5)+.5,f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w12=w1+w2; vec2 t0=(c-1.)/uN,t3=(c+2.)/uN,t12=(c+w2/w12)/uN;
 vec4 r=vec4(texture2D(tH,vec2(t12.x,t0.y)).rgb,1.)*(w12.x*w0.y)+vec4(texture2D(tH,vec2(t0.x,t12.y)).rgb,1.)*(w0.x*w12.y)+vec4(texture2D(tH,t12).rgb,1.)*(w12.x*w12.y)+vec4(texture2D(tH,vec2(t3.x,t12.y)).rgb,1.)*(w3.x*w12.y)+vec4(texture2D(tH,vec2(t12.x,t3.y)).rgb,1.)*(w12.x*w3.y); return max(r.rgb/r.a,0.); }
void main(){
 vec2 b=(vUv-uJ)*uI, c=floor(b)+.5; float ratio=uI.x/uN.x; vec3 s=vec3(0.),m=vec3(0.),q=vec3(0.),mn=vec3(9.),mx=vec3(-9.); vec3 near=vec3(0.); float W=0.,dm=1.,w0=0.;
 for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 t=c+vec2(x,y); vec2 u=clamp(t/uI,.5/uI,1.-.5/uI); vec3 v=enc(texture2D(tC,u).rgb); vec2 e=t-b; float w=exp(-2.4*dot(e,e)); s+=v*w; W+=w; m+=v; q+=v*v; mn=min(mn,v); mx=max(mx,v); dm=min(dm,texture2D(tD,u).r); if(x==0&&y==0){ near=v; w0=exp(-1.25*dot(e,e)/(ratio*ratio)); } }
 vec3 cur=s/W; m/=9.; vec3 sd=sqrt(max(q/9.-m*m,0.)); float d=exp2(dm*log2(uFar+1.))-1.; if(dm>=1.) d=uFar;
 vec2 n=(vUv*2.-1.)*uTan; vec4 k=uPV*vec4((uR*n.x+uUp*n.y+uF)*d+uDC,1.); vec2 h=k.xy/k.w*.5+.5; bool off=uReset>.5||k.w<=0.||h.x<0.||h.y<0.||h.x>1.||h.y>1.;
 if(off){ gl_FragColor=vec4(dec(clamp(cur,mn,mx)),1.); return; }
 float mv=length((h-vUv)*uN); vec3 H=enc(hist(h)); float st=clamp(mv*.12,0.,1.),g=mix(2.4,1.3,st); vec3 lo=mix(m-g*sd,max(mn,m-g*sd),st),hi=mix(m+g*sd,min(mx,m+g*sd),st); vec3 hc=(lo+hi)*.5,he=(hi-lo)*.5+1e-4,dv=(H-hc)/he; float a=max(max(abs(dv.x),abs(dv.y)),max(abs(dv.z),1.)); H=hc+(H-hc)/a;
 float al=.006+.16*w0; al*=mix(1.,1.5,clamp(mv*.03,0.,1.)); gl_FragColor=vec4(dec(mix(H,mix(near,cur,smoothstep(.02,0.,w0)),al)),1.); }` });
    // Son keskinleştirme ve ekrana yazma
    this.out = new ShaderMaterial({ name: 'TaauOut', blending: NoBlending, depthTest: false, depthWrite: false, vertexShader: vs, uniforms: { tH: { value: null }, uN: { value: new Vector2() }, uK: { value: .16 } },
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tH; uniform vec2 uN; uniform float uK;
vec3 S(vec2 o){ return sqrt(clamp(texture2D(tH,vUv+o/uN).rgb,0.,1.)); }
void main(){ vec3 c=S(vec2(0.)),n=S(vec2(0.,1.)),s=S(vec2(0.,-1.)),e=S(vec2(1.,0.)),w=S(vec2(-1.,0.)); vec3 mn=min(c,min(min(n,s),min(e,w))),mx=max(c,max(max(n,s),max(e,w))); vec3 a=sqrt(clamp(min(mn,1.-mx)/max(mx,vec3(1e-3)),0.,1.))*-uK; c=clamp(((n+s+e+w)*a+c)/(1.+4.*a),0.,1.); c*=c;
 c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); float z=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); gl_FragColor=vec4(c+(z-.5)/255.,1.); }` });
  }
  setDepthTexture(t) { this.mat.uniforms.tD.value = t; }
  getDepthTexture() { return this.mat.uniforms.tD.value; }
  setSize(w, h) { this.int.set(w, h); }
  setNative(w, h) { w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); if (w === this.nat.x && h === this.nat.y) return; this.nat.set(w, h); this.H.forEach((t) => t.setSize(w, h)); this.reset = true; }
  // Orijin taşındı: önceki kare yeni eksende hizalı kalır
  cut(f) { this.pc.applyMatrix4(f.M); this.pvp.multiply(new Matrix4().extractRotation(f.M).invert()); }
  // Kare öncesi: kamerayı piksel altı kaydır. Titreşimsiz projeksiyon yeniden izdüşüm için saklanır.
  begin(cam, e, tan) {
    const u = this.mat.uniforms, c = cam.position; this.n++; const ph = Math.min(32, Math.max(8, Math.ceil(8 * (this.nat.x / this.int.x) ** 2))), i = this.n % ph + 1, jx = hal(i, 2) - .5, jy = hal(i, 3) - .5; this.jit.set(jx / this.int.x, -jy / this.int.y);
    const rot = this._r ||= new Matrix4(); rot.copy(cam.matrixWorldInverse).setPosition(0, 0, 0); this.vp.multiplyMatrices(cam.projectionMatrix, rot); u.uPV.value.copy(this.pvp); u.uDC.value.subVectors(c, this.pc); if (u.uDC.value.length() > 420) this.reset = true;
    u.uTan.value.set(tan * cam.aspect, tan); u.uR.value.set(e[0], e[1], e[2]); u.uUp.value.set(e[4], e[5], e[6]); u.uF.value.set(-e[8], -e[9], -e[10]); u.uFar.value = cam.far; u.uJ.value.copy(this.jit); u.uI.value.copy(this.int); u.uN.value.copy(this.nat); cam.setViewOffset(this.int.x, this.int.y, jx, jy, this.int.x, this.int.y);
  }
  end(cam) { cam.clearViewOffset(); this.pvp.copy(this.vp); this.pc.copy(cam.position); }
  render(r, input) {
    const a = this.H[this.k], b = this.H[this.k ^= 1], u = this.mat.uniforms; u.tC.value = input.texture; u.tH.value = a.texture; u.uReset.value = this.reset ? 1 : 0; this.reset = false; this.fullscreenMaterial = this.mat; r.setRenderTarget(b); r.render(this.scene, this.camera);
    this.out.uniforms.tH.value = b.texture; this.out.uniforms.uN.value.copy(this.nat); this.fullscreenMaterial = this.out; r.setRenderTarget(null); r.render(this.scene, this.camera);
  }
  dispose() { this.H.forEach((t) => t.dispose()); this.mat.dispose(); this.out.dispose(); }
}
