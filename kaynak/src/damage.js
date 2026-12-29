// Hasar: her tekerlek, pervane, kanat, kuyruk ve flap ayrı izlenir. Yeniden başlayınca sıfırlanır.
import { plane } from './planes.js';
import { IS_PIT } from './region.js';
import { Vector3 } from 'three';
import { clamp, FT, R2D } from './geo.js';
export const NAMES = { nose: 'Nose wheel', left: 'Left main wheel', right: 'Right main wheel', prop: 'Propeller', engine: 'Engine', wingL: 'Left wing', wingR: 'Right wing', tail: 'Tail', flap: 'Flaps', body: 'Fuselage' };
const WHAT = { nose: ['tire burst', 'broken off'], left: ['tire burst', 'broken off'], right: ['tire burst', 'broken off'], prop: ['bent', 'struck the ground'], engine: ['damaged', 'failed'], wingL: ['damaged', 'torn off'], wingR: ['damaged', 'torn off'], tail: ['damaged', 'torn off'], flap: ['jammed', 'torn off'], body: ['scraped', 'badly damaged'] };
const W = ['nose', 'left', 'right'], FLAT = 2.6, Z0 = () => plane.gearZ;
export const LIM = { burst: 600, snap: 860, noseBurst: 640, noseSnap: 830, fatal: 1700, sideBurst: 23, sideSnap: 36 };
export class Damage {
  constructor(app) { this.app = app; this.d = {}; }
  get on() { return this.app.set.damage !== 'off'; }
  get any() { return Object.keys(this.d).length > 0; }
  get grounded() { return (plane.jet && this.d.body === 2) || this.d.prop === 2 || this.d.engine === 2 || W.some((k) => this.d[k] === 2); }
  list() { return Object.entries(this.d).map(([k, l]) => ({ k, l, t: `${NAMES[k]} ${WHAT[k][l - 1]}` })); }
  reset() {
    const f = this.app.fdm; this.d = {}; this.air = 0; this.z = [...Z0()]; this.zT = [...Z0()]; this.wow = [true, true, true]; this.gt = 0; this.ft = 0; this.vt = 0; this.still = 0; this.shake = 0; this.warnT = {}; this.seq = null; this.now = this.pre = null; f.roll = 0; this.app.input.flapLock = false; this.app.input.dead = false; this.fdmPoints();
  }
  fdmPoints() { // model dosyasındaki yedek temas noktalarını gerçek gövdeye oturtur
    const f = this.app.fdm, s = (i, k, v) => f.s(`contact/unit[${i}]/${k}`, v); const at = (i, x, y, z, mu) => { s(i, 'x-position', x); s(i, 'y-position', y); s(i, 'z-position', z); s(i, 'static_friction_coeff', mu * 1.2); s(i, 'dynamic_friction_coeff', mu); };
    for (const p of plane.con) at(...p);
  }
  say(t, bad = 1, ms = 6000) { this.app.ui.alert(t, bad, ms); }
  hit(k, l, quiet) {
    if (!this.on && k !== 'body') return false; if ((this.d[k] || 0) >= l) return false; const A = this.app, f = A.fdm, i = W.indexOf(k), was = this.d[k] || 0; this.d[k] = l; if (!quiet) this.say(`${NAMES[k]} ${WHAT[k][l - 1]}`, l);
    if (i >= 0) { const p = `gear/unit[${i}]/`; if (l === 1) { this.zT[i] = Z0()[i] + FLAT; f.s(p + 'rolling_friction_coeff', i ? .24 : .16); A.audio.once('bang', .9); this.puff('tyre', i, 14, 1.5, 1); A.rumble(.7, .5, 260); this.shake = Math.max(this.shake, .5); }
      else { this.zT[i] = plane.gearUp; f.s(p + 'rolling_friction_coeff', .5); A.audio.once('crash', .5, 1.35); A.audio.once('bang', .7, .7); A.wreck.detach(k, this.vel().multiplyScalar(.85), 2, A.gy()); this.puff('chip', i, 14, 3, 3); A.rumble(1, .8, 500); this.shake = 1.1; if (!i && !plane.jet) this.hit('prop', 2); } }
    if (k === 'prop') { this.kill(); A.audio.once('crash', .45, 1.6); this.puff('spark', 0, 26, 5, 5); }
    if (k === 'engine') this.kill();
    if (k === 'wingL' || k === 'wingR') { f.roll = (k === 'wingL' ? .09 : -.09) + (was ? 0 : f.roll || 0); A.audio.once('bang', .5, .6); this.shake = Math.max(this.shake, .6); A.rumble(.6, .6, 300); }
    if (k === 'flap') A.input.flapLock = true; A.ui.damage(this.d); return true;
  }
  kill() { const c = this.app.input.c; c.magnetos = 0; c.starter = false; this.app.input.dead = true; if (!this.d.engine) this.d.engine = 2; this.app.fdm.s('propulsion/engine/set-running', 0); if (plane.jet && !plane.fj) this.app.fdm.s('propulsion/engine[1]/set-running', 0); }
  vel() { const S = this.app.S; return new Vector3(S.ve, -S.vd, -S.vn).multiplyScalar(FT); }
  wheel(i) { return new Vector3(...plane.wheels[i]).applyMatrix4(this.app.ac.model.matrixWorld); }
  puff(k, i, n, sp, up) { const p = typeof i === 'number' ? this.wheel(i) : i; this.app.wreck.fx.burst(k, n, p, this.vel().multiplyScalar(.55), sp, up); }
  // Her karede fizikten sonra
  step(dt, S) {
    const A = this.app, f = A.fdm, pk = f.pk; if (this.seq) return; this.pre = this.now || { v: S.kias, f: S.fpm, b: S.phi }; this.now = { v: S.kias, f: S.fpm, b: S.phi };
    for (let i = 0; i < 3; i++) if (this.z[i] !== this.zT[i]) { const v = this.zT[i] > Z0()[i] + 5 ? 60 : 22; this.z[i] = Math.min(this.zT[i], this.z[i] + v * dt); f.s(`gear/unit[${i}]/z-position`, this.z[i]); }
    // --- tekerlek teması
    const touch = S.wow.map((w, i) => w && !this.wow[i]), first = this.air > .35 && touch.some(Boolean); if (S.ground) this.air = 0; else this.air += dt; if (first) this.t0 = .35; this.wow = [...S.wow];
    if (this.t0 > 0) { this.t0 -= dt; const psi = S.psi, side = Math.abs(-S.vn * Math.sin(psi) + S.ve * Math.cos(psi)); this.side = first ? side : this.side;
      const v = pk.map((x) => x * 60 / (plane.tdk || 1)); if (first) { A.lastTouch = 0; if (this.side > LIM.sideBurst && !A.hardened) { const dir = (-S.vn * Math.sin(psi) + S.ve * Math.cos(psi)) > 0 ? 'right' : 'left'; if (this.side > LIM.sideSnap) this.hit(dir, 2); else this.hit(dir, 1); if (this.on) this.say('Landed with side load, line the nose up with the runway', 0, 4500); } }
      A.lastTouch = Math.max(A.lastTouch || 0, v[1], v[2]);
      if (Math.max(v[1], v[2]) > LIM.fatal || v[0] > LIM.fatal) return this.crash(`You hit the ground too hard: ${Math.round(Math.max(...v)).toLocaleString('en-US')} ft/min.`);
      [1, 2].forEach((i) => { if (v[i] > LIM.snap) this.hit(W[i], 2); else if (v[i] > LIM.burst) this.hit(W[i], 1); });
    }
    const n = pk[0] * 60 / (plane.tdk || 1); if (S.wow[0] && n > LIM.noseBurst && !(this.d.nose === 2)) this.hit('nose', n > LIM.noseSnap ? 2 : 1);
    pk.fill(0);
    // --- gövde teması
    const C = S.con, gs = S.gs, bank = Math.abs(S.phi), low = S.agl < 12;
    if (Math.max(...C.slice(3)) > 0 || low) {
      if (C[4] || C[5]) { if (gs > 48 || bank > 1.1) return this.crash('A wingtip hit the ground.'); this.hit(C[4] ? 'wingL' : 'wingR', 1); this.scrape(S, C[4] ? plane.scr.l : plane.scr.r, dt); }
      if (C[3]) { if (S.fpm < -1000 && gs > 40) return this.crash('The tail hit the ground too hard.'); this.tl = (this.tl || 0) + dt; if (this.app.elapsed > 1 && (S.fpm < -350 || this.tl > 1.5)) this.hit('tail', 1); else this.warn('t', 'Tail is scraping, lower the nose a little'); this.scrape(S, plane.scr.t, dt); } else this.tl = 0;
      if (C[10]) { if (this.d.nose !== 2 && (gs > 58 || S.fpm < -900)) return this.crash('The nose hit the ground.'); this.hit(plane.jet ? 'body' : 'prop', 2); this.scrape(S, plane.scr.n, dt); }
      if (C[6] || C[7] || C[8]) { if (W.every((k) => this.d[k] !== 2) && S.fpm < -900) return this.crash('The fuselage hit the ground.'); this.hit('body', 1, true); this.scrape(S, C[6] ? plane.scr.b : C[7] ? plane.scr.bl : plane.scr.br, dt); }
      if (C[9] || C[11] || C[12]) return this.crash('The aircraft flipped over.');
    } else this.scr = 0;
    if (!(C[3] || C[4] || C[5] || C[6] || C[7] || C[8] || C[10])) this.scr = 0; A.audio.scr = this.scr || 0;
    // --- patlak lastik titretir
    if (S.ground && gs > 6 && W.some((k, i) => this.d[k] === 1 && S.wow[i])) { this.shake = Math.max(this.shake, .22 * clamp(gs / 40, 0, 1)); if (Math.random() < dt * 12) { const i = W.findIndex((k, j) => this.d[k] === 1 && S.wow[j]); this.puff('tyre', i, 1, .6, .5); } A.rumble(.18, .25, 80); }
    // --- havada yapı
    if (S.agl > 25 && !S.ground) { const LM = plane.lim;
      const g = S.nz, over = g > LM.g || g < LM.gNeg; this.gt = over ? this.gt + dt : 0; if (g > LM.gBreak || g < LM.gNegBreak) { this.gb = (this.gb || 0) + dt; if (this.gb > .06 && this.on) return this.crash(`The wing failed at ${g.toFixed(1)} G.`, { part: Math.random() < .5 ? 'wingL' : 'wingR' }); } else this.gb = 0;
      if (g > LM.g * .85 || g < LM.gNeg * .75) this.warn('g', 'Too many Gs'); if (this.gt > .12) this.hit(S.phi > 0 ? 'wingR' : 'wingL', 1);
      if (S.kias > LM.vne) { this.warn('v', 'Overspeed, cut the throttle and gently raise the nose'); this.shake = Math.max(this.shake, clamp((S.kias - LM.vne) / 60, 0, .5)); } this.vt = S.kias > LM.vBreak ? this.vt + dt : 0; if (this.vt > .7) return this.crash('You went far past the never-exceed speed and lost a wing.', { part: 'wingL' });
      const vfe = plane.vfe(S.flap); if (S.flap > .05 && S.kias > vfe + 6) { if (!this.d.flap) this.warn('f', `Flap speed limit ${vfe} kt`); this.ft = S.kias > vfe + 18 ? this.ft + dt : 0; if (this.ft > 1.6 && this.on && this.hit('flap', 1)) A.input.c.flaps = S.flap; } else this.ft = 0;
    }
    // --- su
    if (!S.paved && S.agl < plane.sit + 2.1 && A.inWater(S.pos.x, S.pos.z, S.msl * FT)) return this.crash(IS_PIT ? 'You came down in the river. The aircraft flipped over in the water.' : 'You came down in the water. The aircraft flipped over.', { water: true });
    // --- hareket edemiyor
    if (this.grounded && gs < 1.5 && S.agl < 12 && !A.td) { this.still += dt; if (this.still > 2.2) { this.still = -1e9; A.finish('The aircraft can no longer move', 'The aircraft is repaired when you restart.', [], false); } } else if (gs > 3) this.still = 0;
  }
  scrape(S, p, dt) { const g = clamp(S.gs / 40, 0, 1); this.scr = Math.max(this.scr || 0, g); if (S.gs < 3) return; const w = new Vector3(...p).applyMatrix4(this.app.ac.model.matrixWorld); w.y = Math.max(w.y, this.app.gy() + .05); if (Math.random() < dt * 90 * g) this.app.wreck.fx.burst(S.paved ? 'spark' : 'grass', S.paved ? 5 : 1, w, this.vel().multiplyScalar(S.paved ? .8 : .5), S.paved ? 2.5 : 1, S.paved ? 2 : 1.2); this.shake = Math.max(this.shake, .35 * g); this.app.rumble(.35 * g, .5 * g, 90); }
  warn(k, t) { const n = performance.now(); if (n - (this.warnT[k] || -1e9) < 4500) return; this.warnT[k] = n; this.say(t, 0, 3500); }
  // --- kaza sahnesi
  crash(why, o = {}) {
    const A = this.app, S = A.S; if (this.seq || A.over) return; const w = A.wreck, sp = Math.hypot(S.gs * 1.688, S.fpm / 60) * FT, big = sp > 27 || S.fpm < -2200, gy = A.gy(), v = this.vel();
    const P = this.pre || { v: S.kias, f: S.fpm, b: S.phi }; document.querySelector('#hud').hidden = true; this.seq = { t: 0, why, o, big, stats: [['Speed', Math.round(P.v) + ' kt'], ['Vertical speed', Math.round(P.f).toLocaleString('en-US') + ' ft/min'], ['Bank', Math.round(Math.abs(P.b) * R2D) + '°']] };
    A.input.enabled = false; A.ui.goal(''); A.ui.clearAlerts(); this.kill(); A.audio.scr = 0; A.audio.once(o.water ? 'splash' : 'crash', 1, big ? .8 : 1); A.audio.once('bang', .9, .55); A.rumble(1, 1, 900); this.shake = 1.6;
    if (o.water) { this.d.body = 2; if (!plane.jet) this.d.prop = 2; } else if (!o.part || S.agl < 30) { this.d.body = 2; if (!plane.jet) this.d.prop = 2; for (const k of W) if (big || Math.random() < .6) this.d[k] = 2; if (big) { this.d[S.phi > 0 ? 'wingR' : 'wingL'] = 2; if (sp > 42) { this.d.wingL = this.d.wingR = 2; this.d.tail = 2; } } } else this.d[o.part] = 2;
    A.cam = 'crash'; A.crashYaw = Math.atan2(v.x, -v.z) + .75; w.start(S, gy, { stop: o.wall }); if (o.water) { w.body.v.multiplyScalar(.45); w.body.v.y = 0; }
    for (const [k, l] of Object.entries(this.d)) if (l === 2 && !['body', 'engine', 'flap'].includes(k) && !o.water) w.detach(k, v.clone().multiplyScalar(o.wall ? -.1 : .75), big ? 6 : 3, S.agl < 60 && !o.wall ? gy : undefined);
    const p = S.pos.clone(); p.y = Math.max(p.y - .8, gy + .2); const vv = v.clone().multiplyScalar(.3); vv.y = 0; if (o.water) w.fx.burst('water', 90, p, vv, 6, 9); else { w.fx.burst(S.paved ? 'dust' : 'grass', big ? 60 : 34, p, vv, big ? 8 : 5, 4); w.fx.burst('dust', 26, p, vv, 6, 3); w.fx.burst('spark', S.paved || o.wall ? 60 : 14, p, v.clone().multiplyScalar(.6), 8, 7); w.fx.burst('chip', big ? 50 : 22, p, vv, 8, 8); }
  }
  // kaza sahnesini ilerlet; bitince rapor
  play(dt) {
    const q = this.seq, A = this.app, S = A.S, w = A.wreck; q.t += dt; const slow = q.t < .9 ? .55 : 1, h = dt * slow; const b = w.body; A.world.probeY = b.p.y + 2; const gm = A.world.ground(b.p.x, b.p.z); A.gm = gm; const gy = A.gy(b.p, gm);
    if (q.o.water) { const f = Math.exp(-h * 1.5); b.v.x *= f; b.v.z *= f; b.p.addScaledVector(b.v, h); b.p.y += (gy + .1 - Math.min(1.3, q.t * .28) - b.p.y) * Math.min(1, h * 3); const e = A.waterTilt ||= {}; if (!q.ax) q.ax = new Vector3(0, 1, 0).applyQuaternion(b.q).normalize(); if (q.t < 1.5) b.q.premultiply(new (b.q.constructor)().setFromAxisAngle(q.ax, -h * .32)); if (Math.random() < h * 14) w.fx.burst('water', 2, b.p, b.v, 1.5, 1.5); }
    else { if (q.o.part && !q.lh) b.w.addScaledVector(new Vector3(q.o.part === 'wingL' ? 1 : -1, 0, 0).applyQuaternion(b.q), h * 2.4); const r = w.update(h, gy, S.paved); if (r.hit > 3.5 && q.t - (q.lh || -1) > .3) { q.lh = q.t; A.audio.once('crash', clamp(r.hit / 14, .15, .8), .8 + Math.random() * .5); A.rumble(.8, .6, 200); this.shake = Math.max(this.shake, clamp(r.hit / 12, .2, 1)); w.fx.burst('dust', 10, b.p.clone().setY(gy + .3), b.v.clone().multiplyScalar(.3), 4, 2); if (r.hit > 14 && !q.big) { q.big = true; } if (r.hit > 9) { ['wingL', 'wingR', 'tail', 'left', 'right', 'nose', 'prop'].forEach((k) => { if (Math.random() < clamp((r.hit - 8) / 14, 0, .8)) { this.d[k] = 2; w.detach(k, b.v, 5, gy); } }); this.d.body = 2; } }
      const v = b.v.length(); if (r.ground && v > 2 && Math.random() < h * 40) w.fx.burst(S.paved ? 'spark' : 'grass', S.paved ? 4 : 2, b.p.clone().setY(gy + .1), b.v.clone().multiplyScalar(.6), 3, 2); if (q.big && Math.random() < h * 16) w.fx.add('smoke', b.p.clone().add(new Vector3(-1.4, 0, 0).applyQuaternion(b.q)), new Vector3(0, 1.4, 0)); }
    S.pos.copy(b.p); S.q.copy(b.q); S.rpm *= Math.exp(-dt * 5); S.running = false; S.gs = b.v.length() / .5144; S.ground = false; S.stallWarn = 0;
    const end = b.t > 1.2 && b.v.length() < .6 ? 2.6 : 5; if (q.t > (q.o.water ? 4 : end) && !q.fade) { q.fade = q.t; A.ui.fade(true); } if (q.fade && q.t > q.fade + .9 && !A.over) { A.finish('Crash', q.why, q.stats, false); }
  }
}
