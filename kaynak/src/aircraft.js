import { full } from './ils.js';
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, DoubleSide, FrontSide, Group, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, ShaderMaterial, Sprite, SpriteMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, wrap360, wrap180, R2D, MAGVAR } from './geo.js';
import { Panel } from './panel738.js';
import { Panel16 } from './panel16.js';
const HIDE = /^C:cabin_1$|CommStby|CommUse|NavStby|NavUse|KX165Line|^nav\d:Screen|indicator\.|^ap:ann|^tc:TURNflag|^xpdr:LabelReply|^dme:(Left|Right|n1|n2|hld|Label3|Kts|Min|Miles)|Ident-light|xpdr:(alt|on|stby|test|off)$|xpdr:glass|hob:glass|vor\d:(TO|FR|GS_in_range)|adf:Marker|aud:(A|M|O|COM1|COM2|NAV1|NAV2|MKR|DME|ADF|AUTO)$|mag:(click|start)|cmp:Deviation/;
const HIDE182 = /Digit|Dashes|Decimal|^dme:(Labels|Min99)|^xpdr:Labels|CommStby|CommUse|NavStby|NavUse|KX165Line|^nav\d:Screen|^kr87:indicator|click|Pick|\.CS$|\.cs$|^vor\d:(TO|FR|GS_in_range)$|^adf:Marker|^ap:ann|^tc:TURNflag|^xpdr:LabelReply|^aud:gma340\.(led|pick|Marker)|^ai:(InopIndicator|CagedIndicator|Adjust(CW|CCW))/;
const tab = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) { const a = T[i - 1], b = T[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / ((b[0] - a[0]) || 1); } return T[T.length - 1][1]; };
export class Aircraft {
  constructor(spec) { const p = this.spec = spec; this.group = new Group(); this.model = new Group(); this.model.rotation.set(0, p.pitch * Math.PI / 180, 0); this.model.position.set(0, 0, p.z); this.group.add(this.model); this.P = {}; this.i = { rpm: 0, vsi: 0, turn: 0, ball: 0, ias: 0, fl: 0, fr: 0, oilT: 60, oilP: 0, suc: 0 }; this.prop = 0; this.wheel = 0; this.hdgErr = 0; }
  async load(onp) {
    const L = new GLTFLoader(), [ext, int] = await Promise.all(['exterior', 'interior'].map((n) => L.loadAsync(`${this.spec.dir}${n}.glb`, onp)));
    this.ext = ext.scene; this.int = int.scene; this.model.add(this.ext, this.int); this.nodes = new Map();
    const sp0 = this.spec, old = sp0.id === 'c172', ANIM = sp0.anim, phys = new Map(), reg = (root, inside) => root.traverse((o) => {
      if (o.name) this.nodes.set((inside ? 'i/' : 'e/') + (o.userData.name || o.name), o);
      if (!o.isMesh) return; const m = o.material; o.castShadow = !m.transparent; o.receiveShadow = true; m.shadowSide = DoubleSide; if (m.map) m.map.anisotropy = 8;
      if (/glass/.test(m.name)) { o.castShadow = false; m.color.setRGB(.55, .7, .72); m.opacity = .16; m.roughness = .04; m.envMapIntensity = 2.2; m.depthWrite = false; m.side = DoubleSide; o.renderOrder = 20; }
      else if (!inside) { if (phys.has(m)) o.material = phys.get(m); else if (!m.isMeshPhysicalMaterial) { const q = new MeshPhysicalMaterial(); phys.set(m, q); MeshStandardMaterial.prototype.copy.call(q, m); q.defines = { STANDARD: '', PHYSICAL: '' }; q.userData = m.userData; q.name = m.name; q.color.setScalar(.74); q.roughness = .5; q.metalness = 0; q.clearcoat = .85; q.clearcoatRoughness = .07; if (sp0.fj) { q.color.setScalar(.42); q.clearcoat = 0; q.roughness = .72; q.envMapIntensity = .7; } q.shadowSide = DoubleSide; if (q.map) q.map.anisotropy = 16; o.material = q; } }
      else { m.roughness = .82; m.envMapIntensity = .5; if (!m.userData.w) { m.userData.w = 1; if (old) m.color.multiply({ r: .86, g: .7, b: .56 }); if (sp0.jet) { m.color.multiplyScalar(.72); m.envMapIntensity = .3; } } }
    });
    // GLTFLoader isimlerdeki ':' ve '.' karakterlerini siler; ham adı parser'dan geri al
    for (const [g, r] of [[ext, this.ext], [int, this.int]]) for (const [o, a] of g.parser.associations) if (o.isObject3D && a.nodes != null) o.userData.name = g.parser.json.nodes[a.nodes].name;
    reg(this.ext, false); reg(this.int, true);
    { const o = this.nodes.get('i/C:cabin_1'); if (o && sp0.id === 'b738') o.visible = false; }      // ön camın üstündeki tutamaklar görüşü kapatıyordu
    for (const [k, o] of this.nodes) if (k.startsWith('i/') && !sp0.jet && (old ? HIDE : HIDE182).test(k.slice(2))) o.visible = false;
    // animasyonları nesne bazında derle (dosyadaki sıra: dıştan içe)
    this.anim = []; const by = new Map();
    for (const [set, pre] of [['ext', 'e/'], ['int', 'i/']]) for (const a of ANIM[set]) { if (a.T && !a.T.length) continue; if (!a.p && a.t !== 'spin' && !/Ring/.test(a.o[0])) continue; for (const n of a.o) { const o = this.nodes.get(pre + n); if (!o) continue; let l = by.get(o); if (!l) by.set(o, l = []); l.push({ ...a, d: new Vector3(...a.d).normalize(), len: a.t === 'translate' ? Math.hypot(...a.d) : 1, c: new Vector3(...a.c), last: NaN }); } }
    for (const [o, l] of by) { if (/^i\/ai:(Pitch|Roll)$|cmp:(Ring|Compass)/.test('i/' + (o.userData.name || ''))) continue; o.matrixAutoUpdate = false; this.anim.push({ o, l, m: new Matrix4() }); }
    const N = (k) => this.nodes.get(k); this.aiPitch = N('i/ai:Pitch'); this.aiRoll = N('i/ai:Roll'); this.cmp = N('i/cmp:Ring') || N('i/cmp:Compass'); if (old) { this.thr = N('i/Throttle'); this.mixK = N('i/Mixture'); this.carb = N('i/CarbHeat'); this.trimW = N('i/TrimWheel'); } this.key = N('i/mag:key'); for (const o of [this.aiPitch, this.aiRoll, this.cmp, this.trimW]) if (o) o.matrixAutoUpdate = false;
    this.blade = sp0.blades.map((n) => N('e/' + n)).filter(Boolean); for (const b of this.blade) b.matrixAutoUpdate = false;
    if (sp0.jet) { this.nodes.get('e/F:windows.frame')?.traverse((o) => { if (o.isMesh) { const m = this.fr = o.material.clone(); m.name = 'cerceve'; m.color.setScalar(.36); m.clearcoat = 0; m.roughness = .8; m.envMapIntensity = .3; o.material = m; } }); this.panel = new (sp0.fj ? Panel16 : Panel)(this.nodes); this.scrN = this.panel.scr.length; }
    this.compact(new Set([...this.anim.map((a) => a.o), this.aiPitch, this.aiRoll, this.cmp, this.thr, this.mixK, this.carb, this.trimW, this.key, ...(this.flags = [1, 2].flatMap((i) => [['NAV', 0], ['GS_out_of_range', 1], ['TO', 2], ['GS_in_range', 3], ['FR', 4]].map(([n, k]) => ({ o: N(`i/vor${i}:${n}`), k }))).filter((f) => f.o)).map((f) => f.o), ...this.blade, ...[].concat(sp0.glass).map((n) => N('e/' + n))].filter(Boolean)));
    if (sp0.ap) this.panel.leds(this.int);
    if (sp0.ab) this.model.add(this.flame = flame(sp0.ab));
    this.disc = new Mesh(new CircleGeometry(sp0.disc[3], 64), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { a: { value: 0 }, w: { value: 0 }, L: { value: 1 }, nB: { value: sp0.disc[4] }, R: { value: sp0.disc[3] } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 v; void main(){ v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 v; uniform float a,w,L,nB,R; void main(){
#include <logdepthbuf_fragment>
 float r=length(v)/R; float t=atan(v.y,v.x); float b=.5+.5*cos(nB*(t-w)); float k=a*(.035+.06*pow(b,6.))*smoothstep(.1,.25,r)*(1.-smoothstep(.97,1.,r)); float tip=smoothstep(.9,.93,r)*(1.-smoothstep(.975,.99,r)); vec3 c=mix(vec3(.05),vec3(.7,.66,.5),tip*.7)*L; gl_FragColor=vec4(c,k*(1.+tip*.5)); }` }));
    this.disc.rotation.y = Math.PI / 2; this.disc.position.set(...sp0.disc.slice(0, 3)); this.disc.renderOrder = 30; this.model.add(this.disc);
    // seyir ışıkları
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d'), gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(.1, 'rgba(255,255,255,.9)'); gr.addColorStop(.2, 'rgba(255,255,255,.34)'); gr.addColorStop(.45, 'rgba(255,255,255,.085)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 64, 64); const gt = new CanvasTexture(gc);
    const sp = (c, p, s) => { const m = new Sprite(new SpriteMaterial({ map: gt, color: c, blending: AdditiveBlending, depthWrite: false, transparent: true })); m.position.set(...p); m.scale.setScalar(s * (sp0.fj ? .8 : sp0.jet ? 2.6 : 1)); this.model.add(m); m.renderOrder = 40; return m; };
    // Gövdeye vuran ışıklar: model eksenlerinde yer, renk ve o anki şiddet
    { const q0 = sp0.lights, K = sp0.fj ? .8 : sp0.jet ? 3.4 : 1, V = (p, dx = 0, dz = 0) => new Vector3(p[0] + dx, p[1], p[2] + dz), C = (r, g, b) => new Vector3(r, g, b); this.nk = K; this.nl = [{ p: V(q0.l, -.25, .12), c: C(1, .05, .02), v: 0 }, { p: V(q0.r, -.25, .12), c: C(.04, 1, .28), v: 0 }, { p: V(q0.t, .15, .1), c: C(1, .95, .85), v: 0 }, { p: V(q0.b, 0, .28), c: C(1, .06, .03), v: 0 }, { p: V(q0.sl, 0, .2), c: C(.9, .95, 1), v: 0 }, { p: V(q0.sr, 0, .2), c: C(.9, .95, 1), v: 0 }]; this.landP = new Vector3(q0.l[0] - (sp0.jet ? 6 : 1.2), 0, q0.l[2] - (sp0.jet ? .8 : .7)); this.landD = new Vector3(-1, 0, -.105).normalize(); this.landI = sp0.jet ? 5200 : 1500; this.land = false; this.flash = 0; this.int.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) m.userData.ic = 1; }); }
    const q = sp0.lights; this.L = { l: sp(0xff2010, q.l, .35), r: sp(0x10ff50, q.r, .35), t: sp(0xffffff, q.t, .3), b: sp(0xff1808, q.b, .32), sl: sp(0xffffff, q.sl, .8), sr: sp(0xffffff, q.sr, .8) };
    this.eye = new Vector3(...sp0.eye); return this;
  }
  // 737'ye özgü hareketler: takım, frenler, ters itki, kumandalar ve ekranlar
  jet(dt, S, c, mag, night, exposure) {
    const P = this.P; this.fanA = ((this.fanA || 0) + Math.min(S.n1 / 100 * 30, 11) * dt) % (Math.PI * 200); for (let i = 0; i < 3; i++) { P[`gear/gear[${i}]/position-norm`] = S.gear; P[`gear/gear[${i}]/compression-norm`] = S.gear > .5 ? S.comp[i] : 0; }
    P['sim/multiplay/generic/float[7]'] = S.ailL; P['sim/multiplay/generic/float[8]'] = S.ailR; P['sim/multiplay/generic/float[9]'] = P['sim/multiplay/generic/float[10]'] = S.elev; P['sim/multiplay/generic/float[11]'] = S.rud; P['surface-positions/flap-pos-norm[0]'] = S.flap;
    const [a, b] = S.spL, [d, e] = S.spR, q = S.gsp, sp = [q, a, a, b, b, q, q, e, e, d, d, q]; sp.forEach((v, i) => { P[`controls/flight/spoiler-${i + 1}`] = v; }); for (const k of ['engines/engine/reverser-pos-norm', 'engines/engine[0]/reverser-pos-norm', 'engines/engine[1]/reverser-pos-norm']) P[k] = S.rev;
    P['b737/controls/flight/spoilers-lever-pos'] = c.spoiler || c.autoSp ? 6 : S.gear > .5 ? 1 : 0; P['b737/controls/gear/lever'] = c.gear ? 1 : 0; const I = this.i; I.th = lerp(I.th ?? c.throttle, c.rev ? 0 : c.throttle, 1 - Math.exp(-dt / .15)); P['controls/engines/engine[0]/throttle'] = P['controls/engines/engine[1]/throttle'] = I.th; P['controls/engines/engine[0]/cutoff'] = P['controls/engines/engine[1]/cutoff'] = c.magnetos ? 0 : 1;
    P['controls/flight/flaps'] = c.flaps; P['controls/flight/elevator-trim'] = c.trim * .12; P['controls/flight/rudder'] = c.rudder; P['controls/gear/brake-parking'] = c.parking ? 1 : 0; P['systems/hydraulic/elevator-manual'] = c.elevator; P['systems/hydraulic/aileron-manual'] = c.aileron; P['orientation/heading-magnetic-deg'] = mag;
    if (this.nt !== night) { this.nt = night; if (!this.im) { this.im = new Map(); this.int.traverse((o) => { if (o.isMesh && o.material.name !== 'ekran') this.im.set(o.material, o.material.color.clone()); }); if (this.fr) this.im.set(this.fr, this.fr.color.clone()); } for (const [m, q] of this.im) m.color.copy(q).multiplyScalar(night ? .3 : 1); }
    this.panel.update(dt, { S, c, mag, nav: this.nav, ils: this.ils, ap: this.ap }, night ? .02 / Math.max(exposure, .001) * 20 : 1.5 / exposure * 3);
  }
  // F-16'ya özgü hareketler
  fighter(dt, S, c, mag, night, exposure) {
    const P = this.P, I = this.i; this.fanA = ((this.fanA || 0) + Math.min(S.n1 / 100 * 30, 11) * dt) % (Math.PI * 200); const cp = S.comp;
    for (let i = 0; i < 3; i++) { P[`gear/gear[${i}]/position-norm`] = S.gear; P[`gear/gear[${i}]/compression-norm`] = S.gear < .9 ? 0 : i ? clamp((cp[i === 1 ? 2 : 1] * .3048 - .02) / .28, 0, 1) : clamp((.09 + cp[0] * .3048) / .25, 0, 1.2); } P['gear/gear/compression-norm'] = P['gear/gear[0]/compression-norm']; P['sim/multiplay/generic/float[7]'] = clamp(-S.steer / 32, -1, 1);
    P['surface-positions/elevator-pos-norm'] = S.stL; P['sim/multiplay/generic/float[4]'] = S.stR; P['sim/multiplay/generic/float[5]'] = S.fpL; P['sim/multiplay/generic/float[6]'] = S.fpR; P['surface-positions/flap-pos-norm'] = S.lef; P['surface-positions/speedbrake-pos-norm'] = S.spd; P['surface-positions/rudder-pos-norm'] = -S.rud;
    I.th = lerp(I.th ?? c.throttle, c.throttle, 1 - Math.exp(-dt / .12)); P['controls/engines/engine/throttle-movement'] = .1 + .8 * I.th; P['controls/flight/elevator'] = -c.elevator; P['controls/flight/aileron'] = c.aileron; P['controls/flight/rudder'] = c.rudder; P['controls/gear/gear-down'] = I.gl = lerp(I.gl ?? 1, c.gear ? 1 : 0, 1 - Math.exp(-dt / .1));
    P['engines/engine[0]/n2'] = S.n2; P['engines/engine[0]/ftit-degc'] = I.ft = lerp(I.ft ?? S.egt, S.egt, 1 - Math.exp(-dt / 1.2)); const nz = S.ab > .02 ? .45 + .55 * S.ab : clamp((62 - S.n1) / 25, 0, .6); P['engines/engine[0]/nozzle-pos-norm-lag'] = I.nz = lerp(I.nz ?? nz, nz, 1 - Math.exp(-dt / .4)); P['engines/engine[0]/oil-pressure-psi'] = S.running ? 25 + S.n2 * .3 : 0; S.noz = I.nz;
    P['f16/avionics/vvi-indicated-speed-fps'] = clamp(I.vsi / 60, -100, 100); P['instrumentation/airspeed-indicator/indicated-speed-kt'] = Math.max(0, I.ias); P['velocities/mach'] = S.mach; const pi = S.theta * R2D, ro = S.phi * R2D; P['orientation/pitch-deg'] = P['instrumentation/attitude-indicator[2]/indicated-pitch-deg'] = pi; P['orientation/roll-deg'] = P['instrumentation/attitude-indicator[2]/indicated-roll-deg'] = ro; P['instrumentation/magnetic-compass/indicated-heading-deg'] = mag;
    if (this.nt !== night) { this.nt = night; if (!this.im) { this.im = new Map(); this.int.traverse((o) => { if (o.isMesh && !/ekran|hud/.test(o.material.name)) this.im.set(o.material, o.material.color.clone()); }); } for (const [m, q] of this.im) m.color.copy(q).multiplyScalar(night ? .3 : 1); }
    this.panel.update(dt, { S, c, mag, nav: this.nav }, night ? .02 / Math.max(exposure, .001) * 20 : 1.5 / exposure * 3, night);
    const f = this.flame; if (f) { I.ab = lerp(I.ab ?? 0, S.ab, 1 - Math.exp(-dt / .12)); f.visible = I.ab > .01; if (f.visible) f.tick(I.ab, performance.now() / 1000, (night ? 5 : 7.5) / exposure, S.kias); }
  }
  // Hareketsiz parçaları malzemeye göre birleştirir: çizim çağrısı üçte bire iner. Kırılabilen ve oynayan parçalara dokunmaz.
  compact(moving) {
    const isP = (o) => !!this.spec.pilot && (o.userData.name || o.parent?.userData.name || '').startsWith(this.spec.pilot);
    for (const n of Object.values(this.spec.parts).flat()) { const o = this.nodes.get('e/' + n); if (o) moving.add(o); } const mk = (m) => [m.type, m.map?.uuid, m.color?.getHexString(), m.emissive?.getHexString(), m.emissiveMap?.uuid, m.normalMap?.uuid, m.roughness, m.metalness, m.opacity, m.transparent, m.alphaTest, m.side, m.depthWrite, m.envMapIntensity, m.vertexColors, m.clearcoat, m.name.includes('glass')].join('|');
    for (const root of [this.ext, this.int]) {
      root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), G = new Map(), M = new Matrix4(), one = new Map(); const visit = (o, mv) => { if (!o.visible) return; mv ||= moving.has(o); if (o.isMesh && !Array.isArray(o.material)) { const k = mk(o.material); if (!one.has(k)) one.set(k, o.material); o.material = one.get(k); if (mv) { if (root === this.int) { o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius < .05) o.castShadow = false; } } else if (!o.children.length) { const g = o.geometry, q = k + '#' + Object.keys(g.attributes).sort().map((a) => a + g.attributes[a].itemSize + g.attributes[a].array.constructor.name + g.attributes[a].normalized).join() + !!g.index + o.castShadow + o.renderOrder + (isP(o) ? 'P' : ''); (G.get(q) || G.set(q, []).get(q)).push(o); } } for (const c of [...o.children]) visit(c, mv); }; visit(root, false);
      for (const L of G.values()) { const pil = isP(L[0]); if (L.length < 2) { if (pil) (this.pilot ||= []).push(L[0]); continue; } const gs = L.map((o) => { const g = o.geometry.clone(); M.multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(M); if (M.determinant() < 0 && g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } } g.morphAttributes = {}; return g; }), g = mergeGeometries(gs, false); if (!g) continue; const m = new Mesh(g, L[0].material); m.castShadow = L[0].castShadow; m.receiveShadow = true; m.renderOrder = L[0].renderOrder; m.name = 'birlesik'; root.add(m); if (pil) (this.pilot ||= []).push(m); for (const o of L) o.removeFromParent(); }
    }
  }
  setView(cockpit) { this.cockpit = cockpit; this.int.visible = true; for (const n of [].concat(this.spec.glass)) { const gl = this.nodes.get('e/' + n); if (gl) gl.visible = !(this.spec.jet && cockpit); } for (const o of this.pilot || []) o.visible = !cockpit; if (this.panel?.hud) this.panel.hud.visible = cockpit; }
  update(dt, S, c, night, exposure) {
    const I = this.i, P = this.P, k = (t) => 1 - Math.exp(-dt / t);
    this.group.position.copy(S.pos); this.group.quaternion.copy(S.q);
    I.ias += (S.kias - I.ias) * k(.12); I.vsi += (S.fpm - I.vsi) * k(1.6); I.turn += ((S.psidot * R2D) / 3 - I.turn) * k(.35); I.ball += (clamp(-10 * S.ny / Math.max(.4, Math.abs(S.nz)), -2.2, 2.2) - I.ball) * k(.25); I.rpm += (S.rpm - I.rpm) * k(.15);
    I.fl += (S.fuelL - I.fl) * k(1.5); I.fr += (S.fuelR - I.fr) * k(1.5); I.oilT += (S.oilT - I.oilT) * k(4); I.oilP += (S.oilP - I.oilP) * k(1); I.suc += ((S.rpm > 900 ? 5 : S.rpm / 900 * 5) - I.suc) * k(1.5);
    const shake = S.running ? Math.sin(performance.now() * .07) * clamp(1 - Math.abs(S.rpm - 700) / 900, .08, .5) : 0;
    P['fdm/jsbsim/velocities/vias-kts'] = Math.max(0, I.ias) + shake * .6; const alt = S.msl; P['instrumentation/altimeter/indicated-altitude-ft'] = alt;
    const hdg = wrap360(S.psi * R2D), mag = wrap360(hdg + MAGVAR); P['instrumentation/heading-indicator/indicated-heading-deg'] = mag; P['autopilot/settings/heading-bug-deg'] = this.bug ?? 270; P['../../params/indicated-heading'] = mag;
    P['instrumentation/turn-indicator/indicated-turn-rate'] = clamp(I.turn, -2, 2); P['instrumentation/slip-skid-ball/indicated-slip-skid'] = -I.ball; P['systems/electrical/outputs/turn-coordinator'] = 24;
    P['instrumentation/vertical-speed-indicator/indicated-speed-fpm-final'] = clamp(I.vsi, -2000, 2000); P['/params/engine/rpm'] = I.rpm + shake * 14;
    P['consumables/fuel/tank[0]/indicated-level-gal_us'] = I.fl; P['consumables/fuel/tank[1]/indicated-level-gal_us'] = I.fr; P['engines/active-engine/indicated-oil-final-temperature-degf'] = I.oilT; P['engines/active-engine/indicated-oil-pressure-psi'] = I.oilP; P['systems/vacuum/suction-inhg'] = I.suc; P['systems/electrical/amps'] = S.running ? 4 : -8;
    P['surface-positions/left-aileron-pos-norm'] = S.ailL; P['surface-positions/right-aileron-pos-norm'] = S.ailR; P['surface-positions/elevator-pos-norm'] = S.elev; P['surface-positions/rudder-pos-norm'] = -S.rud; P['surface-positions/flap-pos-norm'] = S.flap; P['/params/flaps-lever'] = c.flaps; P['controls/flight/elevator-trim'] = c.trim;
    P['/params/aileron'] = c.aileron; P['/params/elevator'] = c.elevator; P['sim/model/c172p/cockpit/yoke-aileron'] = c.aileron; P['sim/model/c172p/cockpit/yoke-aileron-abs'] = Math.abs(c.aileron); P['/params/rudder'] = c.rudder; P['controls/gear/brake-left'] = c.brakeL; P['controls/gear/brake-right'] = c.brakeR;
    P['fdm/jsbsim/fcs/steer-pos-deg'] = S.steer; const d = new Date(); P['sim/model/c172p/local-time-seconds'] = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); P['gear/gear[0]/compression-norm'] = clamp(S.comp[0] / .5, 0, 1); this.wheel += (S.ground ? S.wheel : S.wheel * .98) * .3048 / (this.spec.wr || .18) * dt;
    if (this.spec.fj) this.fighter(dt, S, c, mag, night, exposure); else if (this.spec.jet) this.jet(dt, S, c, mag, night, exposure);
    if (this.spec.cs) { // 182 panelinin kendi adları
      P['../../params/indicated-speed-kts'] = P['fdm/jsbsim/velocities/vias-kts']; P['engines/engine/thruster/rpm'] = P['/params/engine/rpm']; I.map = (I.map ?? 29) + ((S.map ?? 29) - (I.map ?? 29)) * k(.3); I.egt = (I.egt ?? 60) + ((S.egt || 60) - (I.egt ?? 60)) * k(3); I.ff = (I.ff ?? 0) + ((S.ff || 0) * 598 - (I.ff ?? 0)) * k(.6);
      P['instruments/manfold-press/mp-inhg'] = I.map; P['engines/engine/indicated-manfold-fuel-flow-gph'] = I.ff; P['engines/engine/indicated-egt-degf'] = I.egt; P['engines/engine/indicated-cht-degf'] = S.cht || 60; P['engines/engine[0]/egt-bug-norm'] = .6; P['engines/engine/indicated-oil-final-temperature-degf'] = I.oilT; P['engines/engine[0]/indicated-oil-pressure-psi'] = I.oilP; P['instruments/vac/suction-inhg-indicated'] = I.suc; P['instruments/amp/amps-indicated'] = S.running ? 4 : -8;
      P['controls/engines/engine[0]/throttle'] = c.throttle; P['controls/engines/engine[0]/mixture'] = c.mixture < 0 ? 1 : c.mixture; P['controls/engines/engine[0]/propeller-pitch'] = c.prop ?? 1; P['sim/model/c182s/cockpit/flaps-lever'] = c.flaps; P['fdm/jsbsim/fcs/rudder-pos-norm'] = S.rud; P['/params/key'] = c.magnetos; P['instrumentation/altimeter/setting-inhg'] = 29.92;
      this.pk = (this.pk ?? 1) + clamp((c.parking ? 1 : 0) - (this.pk ?? 1), -dt * 2, dt * 2); P['/params/parking'] = this.pk; for (const q of ['lighting/strobe', 'lighting/nav-lights', 'lighting/beacon', 'engines/engine/master-alt', 'engines/engine/master-bat', 'switches/AVMBus1', 'switches/AVMBus2']) P['controls/' + q] = 1; P['controls/lighting/landing-lights'] = night ? 1 : 0;
      P['gear/gear/steering-norm'] = S.steer / 11; for (let i = 0; i < 3; i++) P[`gear/gear[${i}]/compression-norm`] = S.comp[i];
    }
    if (!this.spec.jet) { // VOR göstergeleri: ibreler ILS sapmasını, halka pist yönünü gösterir; sinyal yoksa kırmızı bayrak görünür
      const L = this.ils, ok = !!L?.locOk, gk = !!L?.gsOk; I.loc = (I.loc ?? 0) + ((ok ? full(L.loc) : 0) - (I.loc ?? 0)) * k(.35); I.gsd = (I.gsd ?? 0) + ((gk ? full(L.gs) : 0) - (I.gsd ?? 0)) * k(.35); P['../../params/nav-heading-needle-deflection'] = I.loc * 10; P['../../params/nav-gs-needle-deflection'] = I.gsd; P['../../params/nav-radial-selected'] = L?.rw ? L.crs : 0;
      for (const f of this.flags) f.o.visible = f.k === 0 ? !ok : f.k === 1 ? !gk : f.k === 2 ? ok : f.k === 3 ? gk : false;
    }
    const M = new Matrix4(), T = new Matrix4();
    for (const a of this.anim) {
      let ch = false; for (const l of a.l) { const raw = l.t === 'spin' ? (/Wheel/.test(l.o.join()) ? -this.wheel * R2D : this.spec.fj && /Tire$/.test(l.o[0]) ? this.wheel * R2D * Math.sign(l.f) : this.spec.fj && /FanR/.test(l.o.join()) ? (this.fanA || 0) * R2D : /Tires|Bearing/.test(l.o.join()) ? this.wheel * R2D * Math.sign(l.f) : /fan/.test(l.o.join()) ? -(this.fanA || 0) * R2D : 0) : (P[l.p] ?? 0), v = l.T ? tab(l.T, raw) : raw * l.f + l.off; if (v !== l.last) { l.last = v; ch = true; } } if (!ch) continue;
      a.m.identity(); for (const l of a.l) { if (l.t === 'translate') a.m.multiply(T.makeTranslation(l.d.x * l.last * l.len, l.d.y * l.last * l.len, l.d.z * l.last * l.len)); else { a.m.multiply(T.makeTranslation(l.c.x, l.c.y, l.c.z)); a.m.multiply(M.makeRotationAxis(l.d, l.last / R2D)); a.m.multiply(T.makeTranslation(-l.c.x, -l.c.y, -l.c.z)); } }
      a.o.matrix.copy(a.m); a.o.matrixWorldNeedsUpdate = true;
    }
    const X = new Vector3(-1, 0, 0), rot = (o, c, ax, an, pre) => { o.matrix.makeTranslation(c.x, c.y, c.z).multiply(M.makeRotationAxis(ax, an)); if (pre) o.matrix.multiply(pre); o.matrix.multiply(T.makeTranslation(-c.x, -c.y, -c.z)); o.matrixWorldNeedsUpdate = true; };
    const ac = this.aiC ||= new Vector3(...(this.spec.aiC || [-.38338, -.22142, .10137])), roll = S.phi, pit = clamp(S.theta * R2D, -25, 25); if (this.aiRoll) rot(this.aiRoll, ac, X, -roll); if (this.aiPitch) rot(this.aiPitch, ac, X, -roll, new Matrix4().makeTranslation(0, 0, -.0007 * pit));
    if (this.cmp) { const cc = this.cmC ||= new Vector3(...(this.spec.cmC || [-.36466, 0, .2389])); rot(this.cmp, cc, new Vector3(0, 0, -1), -(mag + clamp(I.turn * 6, -20, 20)) / R2D); }
    if (this.thr) this.thr.position.x = (1 - c.throttle) * .06; if (this.mixK) this.mixK.position.x = c.mixture < 0 ? .0 : (1 - c.mixture) * .06; if (this.carb) this.carb.position.x = c.carbHeat ? .04 : 0;
    this.prop += S.rpm / 60 * 2 * Math.PI * dt; const pc = this.pc ||= new Vector3(...this.spec.prop), fast = smoothstep(350, 800, S.rpm); for (const b of this.blade) { b.matrix.makeTranslation(pc.x, pc.y, pc.z).multiply(M.makeRotationAxis(X, -this.prop)).multiply(T.makeTranslation(-pc.x, -pc.y, -pc.z)); b.matrixWorldNeedsUpdate = true; } for (const b of this.blade) if (b.userData.name !== 'Spinner') b.visible = fast < .9;
    this.disc.visible = fast > .02; this.disc.material.uniforms.a.value = fast; this.disc.material.uniforms.w.value = this.prop * .083; this.disc.material.uniforms.L.value = night ? .01 : 1.2 / exposure * 3;
    // Gece kabin loş, göstergeler ışıklı kalır
    if (!this.spec.jet && !this.spec.fj && this.nt !== night) { this.nt = night; if (!this.im) { this.im = new Map(); this.int.traverse((o) => { for (const m of o.material ? [].concat(o.material) : []) { const a = /interior/i.test(m.name) ? .22 : /pedal|flaps|correction/i.test(m.name) ? .4 : 0; if (a && m.color) this.im.set(m, [m.color.clone(), a]); } }); } for (const [m, [q, a]] of this.im) m.color.copy(q).multiplyScalar(night ? a : 1); }
    const t = performance.now() / 1000, g = (night ? 1.9 : .55) / exposure, ck = this.cockpit, gone = (n) => (this.off?.wingL && (n === 'l' || n === 'sl')) || (this.off?.wingR && (n === 'r' || n === 'sr')); const bc = Math.max(0, Math.sin(t * 5.2)) ** 6, st = t % 1.15 < .05 || (t % 1.15 > .14 && t % 1.15 < .18) ? 1 : 0;
    for (const [n, l] of Object.entries(this.L)) { const v = n === 'b' ? bc * 1.6 : n[0] === 's' ? st * 4 : 1; l.visible = v > .02 && !(ck && n !== 'sl' && n !== 'sr' && n !== 'l' && n !== 'r') && !gone(n); l.material.opacity = Math.min(1, v); l.material.color.set({ l: 0xff2010, r: 0x10ff50, b: 0xff1808 }[n] ?? 0xffffff).multiplyScalar(g * v * 3); }
    { const K = this.nk, k2 = K * K, N = this.nl, V = [gone('l') ? 0 : .34 * k2, gone('r') ? 0 : .30 * k2, .22 * k2, bc * .7 * k2, gone('l') ? 0 : st * 9 * k2, gone('r') ? 0 : st * 9 * k2]; for (let i = 0; i < 6; i++) N[i].v = V[i]; this.flash = night ? st * 420 * K : 0; this.land = night && (S.gear ?? 1) > .5 && (S.agl ?? 0) < 2500 && !this.off?.wingL; }
  }
}
const smoothstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export class Precip {
  constructor() { const n = 2600, p = new Float32Array(n * 6), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); s.set([0, 1], i * 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('s', new BufferAttribute(s, 1));
    this.m = new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { v: { value: new Vector3() }, off: { value: new Vector3() }, L: { value: .1 }, snow: { value: 0 }, box: { value: 26 }, a: { value: .3 } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute float s; uniform vec3 v,off; uniform float snow,box; varying float d; void main(){ vec3 q=mod(position*box+off-cameraPosition,box)-box*.5; vec3 st=v*mix(.028,.012,snow); float l=length(st); st*=min(1.,mix(1.6,.5,snow)/max(l,.001)); vec3 w=cameraPosition+q+st*(s-.5); d=smoothstep(1.6,3.2,length(q))*(1.-smoothstep(box*.3,box*.5,length(q))); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying float d; uniform float L,a; void main(){
#include <logdepthbuf_fragment>
 gl_FragColor=vec4(vec3(L),d*a); }` });
    this.o = new LineSegments(g, this.m); this.o.frustumCulled = false; this.o.visible = false; this.o.renderOrder = 10; }
  update(dt, S, w, lum) { const on = !!w?.precip; this.o.visible = on; if (!on) return; const U = this.m.uniforms, sn = w.precip === 'snow', fall = sn ? 1.4 : 8; U.snow.value = sn ? 1 : 0; const rel = new Vector3((S.windE - S.ve) * .3048, -fall + S.vd * .3048, -(S.windN - S.vn) * .3048); U.v.value.copy(rel); U.off.value.addScaledVector(new Vector3(S.windE * .3048, -fall, -S.windN * .3048), dt); const b = U.box.value; U.off.value.set(U.off.value.x % b, U.off.value.y % b, U.off.value.z % b); U.L.value = lum; U.a.value = sn ? .75 : .22; }
}

// Art yakıcı alevi: iç içe koniler, şok elmasları ve lülede parıltı
function flame(at) {
  const g = new Group(), L = 6.2, N = 40, M = 28, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { pos.push(i / N, j / M * Math.PI * 2, 0); uv.push(i / N, j / M); } for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j; idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
  const mk = (r0, len, kind) => { const b = new BufferGeometry(); b.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); b.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); b.setIndex(idx); const m = new Mesh(b, new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { a: { value: 0 }, t: { value: 0 }, I: { value: 1 }, r0: { value: r0 }, len: { value: len } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
uniform float a,t,r0,len; varying vec2 v; varying float f; void main(){ v=uv; float x=position.x; float r=r0*(1.+.10*sin(x*22.)*(1.-x))*pow(1.-x,${kind ? '.75' : '.55'})*(.75+.25*a); r*=1.+.03*sin(t*61.+x*17.); vec3 p=vec3(x*len*(.45+.55*a)*(1.+.02*sin(t*83.)), r*cos(position.y), r*sin(position.y)); vec3 n=normalize(vec3(.12,cos(position.y),sin(position.y))); vec4 mv=modelViewMatrix*vec4(p,1.); f=abs(dot(normalize(normalMatrix*n),normalize(-mv.xyz))); gl_Position=projectionMatrix*mv;
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform float a,t,I; varying vec2 v; varying float f; void main(){
#include <logdepthbuf_fragment>
 float x=v.x; float d=pow(.5+.5*cos(x*44.-.5),6.)*smoothstep(.02,.08,x)*(1.-smoothstep(.35,.8,x)); float fade=pow(1.-x,1.6)*pow(f,1.4); ${kind ? 'vec3 c=mix(vec3(1.,.72,.42),vec3(1.,.45,.16),x)*(.55+1.9*d);' : 'vec3 c=mix(vec3(.45,.36,1.),vec3(1.,.38,.12),smoothstep(0.,.55,x))*.42;'} c*=.93+.07*sin(t*47.+x*31.); gl_FragColor=vec4(c*I*fade*(.35+.65*a),1.); }` })); m.frustumCulled = false; m.renderOrder = 32; g.add(m); return m; };
  const A = [mk(.43, L, 0), mk(.27, L * .62, 1)]; const c = document.createElement('canvas'); c.width = c.height = 64; const q = c.getContext('2d'), k = q.createRadialGradient(32, 32, 2, 32, 32, 32); k.addColorStop(0, '#fff'); k.addColorStop(.25, 'rgba(255,200,140,.7)'); k.addColorStop(1, 'rgba(255,120,40,0)'); q.fillStyle = k; q.fillRect(0, 0, 64, 64);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), blending: AdditiveBlending, depthWrite: false, transparent: true })); s.renderOrder = 33; g.add(s); g.position.set(...at); g.visible = false;
  g.tick = (a, t, I) => { for (const m of A) { const u = m.material.uniforms; u.a.value = a; u.t.value = t % 100; u.I.value = .8; } s.scale.setScalar(1.3 + .9 * a); s.position.x = .25; s.material.color.setRGB(1, .62, .34).multiplyScalar(I * (.022 + .03 * a)); }; return g;
}
