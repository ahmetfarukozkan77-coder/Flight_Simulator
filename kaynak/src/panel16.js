// F-16 göstergeleri: cam üstü ekran (HUD), iki çok işlevli ekran, DED, yakıt ve yön göstergesi. Hepsi burada çizilir.
import { AdditiveBlending, CanvasTexture, DoubleSide, Matrix3, Matrix4, ShaderMaterial, Vector3 } from 'three';
import { Panel } from './panel738.js';
import { clamp, wrap180, wrap360, R2D, FT, MAGVAR } from './geo.js';
import { plane, thrText } from './planes.js';
const G = '#3dff6a', C = '#35e4ff', A = '#ffb300', R = '#ff3a2f', Y = '#e9edf0', M = '#ff5cf4', H = 1024, FOV = 26, TOP = 7, PX = H / FOV; // HUD tuvali 26°×26°, burun ekseni üst kenardan 7° aşağıda
const pad = (n, k) => String(Math.round(n)).padStart(k, '0');
export class Panel16 extends Panel {
  constructor(nodes) {
    super(new Map()); this.nodes = nodes; this.mk = this.maker(nodes);
    this.mk(['mfd_left:MFDimage1'], this.map, 512, 512); this.mk(['mfd_right:MFDimage1', 'mfd_right:MFDimage2'], this.sys, 512, 512); this.mk(['ded:poly.003'], this.ded, 512, 170); this.mk(['pfd:PFDscreen'], this.pfl, 512, 150); this.mk(['EHSI:EHSI-Display'], this.hsi, 384, 384); this.mk(['rwr:bkg'], this.rwr, 192, 192);
    const o = nodes.get('i/hud:HUDImage2'); if (!o) return; const c = document.createElement('canvas'); c.width = c.height = H; this.hg = c.getContext('2d'); const t = this.ht = new CanvasTexture(c); t.anisotropy = 4;
    // Yazılar camın üstünde değil sonsuzda durur: her piksel, gözden geçtiği yöne göre tuvalden okunur
    this.hm = new ShaderMaterial({ name: 'hud', transparent: true, depthWrite: false, depthTest: true, side: DoubleSide, blending: AdditiveBlending, uniforms: { m: { value: t }, L: { value: 1 }, inv: { value: new Matrix3() } }, vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
uniform mat3 inv; varying vec3 d; void main(){ vec4 w=modelMatrix*vec4(position,1.); d=inv*(w.xyz-cameraPosition); gl_Position=projectionMatrix*viewMatrix*w;
#include <logdepthbuf_vertex>
}`, fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D m; uniform float L; varying vec3 d; void main(){
#include <logdepthbuf_fragment>
 vec3 q=normalize(d); vec2 a=degrees(vec2(atan(q.y,-q.x),asin(q.z))); vec2 u=vec2(.5+a.x/${FOV}.,1.-(${TOP}.-a.y)/${FOV}.); if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) discard; float k=texture2D(m,u).g; gl_FragColor=vec4(vec3(.10,1.,.24)*k*L,1.); }` });
    o.traverse((x) => { if (x.isMesh) { x.material = this.hm; x.castShadow = false; x.renderOrder = 45; this.hud = x; } }); this.mv = new Matrix4();
  }
  update(dt, d, lum, night) {
    if (this.hud) { this.hud.parent.updateWorldMatrix(true, false); this.hm.uniforms.inv.value.setFromMatrix4(this.mv.copy(this.hud.matrixWorld).invert()); this.hm.uniforms.L.value = night ? .55 : .85; if (this.hud.visible && (this.hf = !this.hf)) { this.hudDraw(this.hg, d); this.ht.needsUpdate = true; } }
    super.update(dt, d, lum);
  }
  all(d) { if (this.hud) { this.hudDraw(this.hg, d); this.ht.needsUpdate = true; } super.all(d); }
  hudDraw(g, { S, mag, nav, c }) {
    g.fillStyle = '#000'; g.fillRect(0, 0, H, H); const cx = H / 2, by = TOP * PX, W = '#0f0'; g.strokeStyle = g.fillStyle = W; g.lineWidth = 4; g.lineCap = 'round'; const T = (t, x, y, s = 30, al = 'center') => this.tx(g, t, x, y, s, W, al), ln = (...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 4) { g.moveTo(p[i], p[i + 1]); g.lineTo(p[i + 2], p[i + 3]); } g.stroke(); };
    ln(cx - 14, by, cx + 14, by, cx, by - 14, cx, by + 14); // burun ekseni
    // uçuş yolu işareti: hız yönü gövde ekseninde
    const vy = clamp(S.beta || 0, -9, 9), va = clamp(S.alpha || 0, -5, 17.5), sl = S.kias > 40, fx = cx + (sl ? vy : 0) * PX, fy = by + (sl ? va : 0) * PX;
    // yunuslama merdiveni: ufka göre gerçek açıda
    g.save(); g.beginPath(); g.rect(cx - 175, 40, 350, H - 210); g.clip(); g.translate(cx, by); g.rotate(-S.phi); const p = S.theta * R2D; for (let a = -90; a <= 90; a += 5) { const y = (p - a) * PX; if (Math.abs(y) > 900) continue; if (!a) { ln(-170, y, -50, y, 50, y, 170, y); continue; } const s = Math.sign(a), k = 14 * s; g.setLineDash(a < 0 ? [16, 11] : []); ln(-125, y, -50, y, 50, y, 125, y); g.setLineDash([]); ln(-125, y, -125, y + k, 125, y, 125, y + k); if (Math.abs(a) < 90) { T(Math.abs(a), -156, y + 2, 32); T(Math.abs(a), 156, y + 2, 32); } } g.restore();
    g.beginPath(); g.arc(fx, fy, 13, 0, 7); g.stroke(); ln(fx - 40, fy, fx - 13, fy, fx + 13, fy, fx + 40, fy, fx, fy - 13, fx, fy - 30);
    if (S.gear > .5 && !S.ground) { const y = (e) => fy + ((S.alpha || 0) - e) * 9; g.beginPath(); g.moveTo(fx - 48, y(15) - 0); g.lineTo(fx - 62, y(15)); g.lineTo(fx - 62, y(11)); g.lineTo(fx - 48, y(11)); g.moveTo(fx - 62, y(13)); g.lineTo(fx - 52, y(13)); g.stroke(); } // 11–15° hücum açısı köşeli ayracı
    // hız ve irtifa şeritleri (camın üst kısmı dar olduğu için içeride durur)
    const sy = by + 190, hh = 130, X = 252, Z = H - X; g.save(); g.beginPath(); g.rect(0, sy - hh, H, hh * 2); g.clip(); const v = S.kias < 20 ? 0 : S.kias; for (let q = Math.floor((v - 80) / 10) * 10; q < v + 80; q += 10) { if (q < 0) continue; const y = sy - (q - v) * 2.1; ln(X + 62, y, q % 50 ? X + 52 : X + 42, y); if (q % 50 === 0) T(q / 10, X + 36, y + 1, 30, 'right'); } const al = S.msl; for (let q = Math.floor((al - 800) / 100) * 100; q < al + 800; q += 100) { const y = sy - (q - al) * .21; ln(Z - 66, y, q % 500 ? Z - 56 : Z - 46, y); if (q % 500 === 0) T((q / 1000).toFixed(1), Z - 40, y + 1, 30, 'left'); } g.restore();
    for (const [x, w, t] of [[X - 32, 84, Math.round(v)], [Z - 62, 106, Math.round(al / 10) * 10]]) { g.fillStyle = '#000'; g.fillRect(x, sy - 24, w, 48); g.strokeRect(x, sy - 24, w, 48); T(t, x + w / 2, sy + 2, 40); }
    T((S.nz || 0).toFixed(1) + ' G', X + 18, sy - hh - 28, 36); const L = [(S.mach || 0).toFixed(2) + ' M', 'MAX ' + this.gm(S).toFixed(1), 'α ' + (S.kias > 40 ? S.alpha : 0).toFixed(1), S.ab > .02 && 'AB'], ra = Math.max(0, S.agl - plane.sit), to = nav?.rt?.to, D = to ? Math.hypot(to.thr.x - S.pos.x, to.thr.z - S.pos.z) / 1852 : 0; L.filter(Boolean).forEach((t, i) => T(t, X - 40, sy + hh + 34 + i * 40, 35, 'left'));
    [ra < 5000 && 'R ' + (ra < 100 ? Math.round(ra) : Math.round(ra / 10) * 10), !S.ground && S.gear > .98 && 'GEAR', to && to.id.split(' ')[0], to && D.toFixed(1) + ' NM'].filter(Boolean).forEach((t, i) => T(t, Z + 40, sy + hh + 34 + i * 40, 35, 'right')); if (S.spd > .05) T('SPD BRK', cx, 620, 28);
    // yön şeridi altta
    const yh = H - 128; g.save(); g.beginPath(); g.rect(cx - 170, yh - 60, 340, 90); g.clip(); for (let h = Math.floor((mag - 20) / 5) * 5; h < mag + 20; h += 5) { const x = cx + (h - mag) * 11; ln(x, yh, x, yh + (h % 10 ? 10 : 18)); if (h % 10 === 0) T(pad(wrap360(h) / 10 % 36 || 36, 2), x, yh - 20, 32); } g.restore(); g.fillStyle = '#000'; g.fillRect(cx - 38, yh + 26, 76, 40); g.strokeRect(cx - 38, yh + 26, 76, 40); T(pad(mag % 360 || 360, 3), cx, yh + 47, 36); ln(cx, yh + 26, cx, yh + 4);
    if (S.stallWarn > .3) T('AOA', cx, 700, 44);
  }
  gm(S) { this.mg = S.ground && S.gs < 30 ? 1 : Math.max(this.mg || 1, S.nz || 0); return this.mg; }
  map(g, d) { const { S, mag, nav } = d; g.save(); g.beginPath(); g.rect(0, 0, 512, 470); g.clip(); g.translate(-28, 40); g.scale(.86, .86); const k = this.nd; k.call(this, g, d); g.restore(); this.tx(g, 'HSD', 200, 490, 26, G); }
  sys(g, { S, c }) { g.translate(100, 26); g.scale(.79, .9);
    const row = (y, n, v, f, col = G) => { this.tx(g, n, 44, y, 26, Y, 'left'); g.strokeStyle = '#46525c'; g.lineWidth = 2; g.strokeRect(150, y - 13, 210, 26); g.fillStyle = col; g.fillRect(152, y - 11, 206 * clamp(f, 0, 1), 22); this.tx(g, v, 478, y, 28, col, 'right'); }; this.tx(g, 'ENGINE', 256, 38, 26, C);
    row(84, 'RPM', S.n2.toFixed(0) + ' %', S.n2 / 100); row(126, 'FTIT', Math.round(S.egt) + ' °C', S.egt / 1000, S.egt > 950 ? A : G); row(168, 'NOZZLE', Math.round((S.noz || 0) * 100) + ' %', S.noz || 0); row(210, 'FLOW', Math.round((S.ff || 0) * 360) * 10 + ' PPH', (S.ff || 0) * 3600 / 60000); const fu = (S.fuelL + S.fuelR) * 6.02; row(252, 'FUEL', Math.round(fu / 10) * 10 + ' LB', fu / 7000, fu < 1000 ? R : G);
    this.tx(g, thrText(c.throttle), 256, 306, 40, S.ab > .02 ? A : G); g.strokeStyle = '#46525c'; g.strokeRect(40, 336, 432, 116); const b = (x, y, n, on, col = G) => { this.tx(g, n, x, y, 25, on ? col : '#5a666f'); }; b(140, 364, S.gear > .98 ? 'GEAR DOWN' : S.gear < .02 ? 'GEAR UP' : 'GEAR', S.gear > .02, S.gear > .98 ? G : A); b(370, 364, 'SPEEDBRAKE', S.spd > .05, A); b(140, 400, 'PARK BRAKE', c.parking, A); b(370, 400, 'AFTERBURNER', S.ab > .02, A); b(140, 434, 'FLCS', S.running); b(370, 434, `MAX ${this.gm(S).toFixed(1)} G`, 1); this.tx(g, 'SYS', 256, 490, 24, G);
  }
  ded(g, { S, mag, nav }) { const L = (t, y) => this.tx(g, t, 138, y, 34, G, 'left'), rt = nav?.rt, t = rt?.to?.thr, d = new Date(); if (t) { const D = Math.hypot(t.x - S.pos.x, t.z - S.pos.z) / 1852, br = wrap360(Math.atan2(t.x - S.pos.x, -(t.z - S.pos.z)) * R2D + MAGVAR); L(`STPT  ${rt.to.id}`, 34); L(`BRG ${pad(br, 3)}°   ${D.toFixed(1)} NM`, 84); } else { L(`HDG  ${pad(mag % 360 || 360, 3)}°`, 34); L(`GS ${Math.round(S.gs)}   TAS ${Math.round(S.ktas)}`, 84); } L(`TIME ${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}:${pad(d.getSeconds(), 2)}`, 134); }
  pfl(g, { S }) { const w = [!S.running && 'ENGINE OFF', S.fuelL + S.fuelR < 170 && 'FUEL LOW', S.stallWarn > .3 && 'HIGH AOA', !S.ground && S.gear < .5 && S.kias < 190 && 'GEAR UP'].filter(Boolean); this.tx(g, w[0] || 'NO FAULTS', 256, 75, 54, w.length ? A : G); }
  hsi(g, { S, mag, nav }) { g.save(); g.translate(192, 200); g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 3; for (let h = 0; h < 360; h += 5) { g.save(); g.rotate((h - mag) / R2D); g.fillRect(-1.5, -150, 3, h % 10 ? 9 : 17); if (h % 30 === 0) this.tx(g, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[h] ?? h / 10, 0, -116, 32); g.restore(); } const t = nav?.rt?.to?.thr; if (t) { const br = wrap180(Math.atan2(t.x - S.pos.x, -(t.z - S.pos.z)) * R2D + MAGVAR - mag); g.save(); g.rotate(br / R2D); g.strokeStyle = M; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 90); g.lineTo(0, -90); g.moveTo(-15, -68); g.lineTo(0, -92); g.lineTo(15, -68); g.stroke(); g.restore(); } g.strokeStyle = Y; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -24); g.lineTo(0, 30); g.moveTo(-26, 2); g.lineTo(26, 2); g.moveTo(-11, 26); g.lineTo(11, 26); g.stroke(); g.fillStyle = A; g.beginPath(); g.moveTo(0, -152); g.lineTo(-11, -174); g.lineTo(11, -174); g.fill(); g.restore(); }
  rwr(g) { g.strokeStyle = '#1f8a3c'; g.lineWidth = 3; for (const r of [30, 60, 86]) { g.beginPath(); g.arc(96, 96, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(86, 96); g.lineTo(106, 96); g.moveTo(96, 86); g.lineTo(96, 106); g.stroke(); }
}
