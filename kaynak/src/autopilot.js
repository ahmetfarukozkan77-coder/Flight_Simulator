// 737 otopilotu: HDG SEL, LNAV, ALT HOLD, LVL CHG ve hız tutan otomatik gaz.
// Kumandaları input.update'ten sonra, uçuş modelinden önce yazar. Pilot kumandaya dokununca bırakır.
import { FT, R2D, D2R, MAGVAR, clamp, wrap180, wrap360 } from './geo.js';
import { plane } from './planes.js';
const G = 9.81, KT = .5144, mv = (v, t, r) => v + clamp(t - v, -r, r), LIM = { spd: [110, 340], alt: [100, 37000] };
export class Autopilot {
  constructor(app) { this.app = app; this.sel = { spd: 220, hdg: 360, alt: 5000 }; this.off(); }
  off() { this.on = this.at = false; this.lat = 'hdg'; this.ver = 'alt'; this.atm = ''; this.hold = 0; this.rt = null; this.cap = false; this.warned = false; }
  // Yeni uçuş: pencereler rotaya ve uçağın durumuna göre dolar, dokunulmamış değerler devreye girerken o anki uçuşa eşitlenir
  reset(S, rt) { this.off(); this.own = {}; this.f = null; if (!S || !plane.ap) return; const m = wrap360(S.psi * R2D + MAGVAR); this.sel.hdg = Math.round(m) % 360 || 360; this.sel.spd = S.ground ? 220 : Math.round(clamp(S.kias, 130, 320)); this.sel.alt = rt?.cruise ? Math.round(rt.cruise / 100) * 100 : S.ground ? Math.ceil((S.msl + 4000) / 1000) * 1000 : Math.round(S.msl / 100) * 100; }
  // Uçağın o anki flap, takım ve ağırlığına göre izin verilen hız aralığı
  range(S, c) { const vs = plane.vs(S.flap) * Math.sqrt((S.weight || 125000) / 125000); return [vs * 1.24, Math.min(plane.v.vne - 6, plane.vfe(Math.max(c.flaps, S.flap)) - 4, c.gear || S.gear > .02 ? plane.v.gear - 6 : 999)]; }
  say(t, ms = 1700) { this.app.ui.msg(t, ms); }
  ready(what) { const S = this.app.S; if (!plane.ap) { this.say('This aircraft has no autopilot'); return false; } if (S.ground) { this.say(`${what} works in the air`); return false; } if (what === 'Autopilot' && S.agl - plane.sit < 400) { this.say('Climb above 400 ft first'); return false; } if (what !== 'Autopilot' && !S.running) { this.say('The engines are off'); return false; } return true; }
  // k: cmd, at, hdg, lnav, alt, lvl veya spd/hdg/alt + '+'/'-' (n: adım çarpanı)
  event(k, n = 1) {
    const S = this.app.S, s = this.sel; if (/[+-]$/.test(k)) { if (!plane.ap) return; const w = k.slice(0, -1).replace('sel', ''), d = (k.endsWith('+') ? 1 : -1) * n; this.own[w] = 1; if (w === 'hdg') s.hdg = wrap360(Math.round(s.hdg + d)) || 360; else if (w === 'spd') s.spd = clamp(Math.round(s.spd + d), ...LIM.spd); else { s.alt = clamp(Math.round(s.alt / 100 + d) * 100, ...LIM.alt); this.altT = 1; } return; }
    const snd = () => this.app.audio.once('click', .4);
    if (k === 'at') { if (this.at) { this.at = false; this.atm = ''; snd(); this.say('Autothrottle off'); return; } if (!this.ready('Autothrottle')) return; this.speed(S); this.at = true; snd(); this.say(`Autothrottle ${s.spd} kt`); return; }
    if (k === 'cmd' && this.on) { this.release(true); return; }
    if (k === 'lnav' && this.on && this.lat === 'lnav') k = 'hdg'; if (k === 'lnav' && plane.ap && !this.app.follow) { this.say('Plan a route with a destination first', 2200); return; }
    if (!this.ready('Autopilot')) return; const was = this.on; if (!was) this.engage(S); snd();
    if (k === 'hdg') { if (!this.own.hdg) s.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; this.lat = 'hdg'; } else if (k === 'lnav') { this.lat = 'lnav'; this.rt = null; } else if (k === 'alt') this.level(S.msl + S.fpm * .06); else if (k === 'lvl') { if (Math.abs(s.alt - S.msl) < 150) { this.level(s.alt); this.say('Set a new altitude first, then press LVL CHG', 2200); return; } this.lvl(S); }
    this.say(was ? { hdg: `Heading ${String(s.hdg).padStart(3, '0')}°`, lnav: 'Following the route', alt: `Holding ${Math.round(this.hold / 10) * 10} ft`, lvl: `${s.alt > S.msl ? 'Climbing' : 'Descending'} to ${s.alt.toLocaleString('en-US')} ft` }[k] : 'Autopilot on');
  }
  speed(S) { if (this.own.spd) return; const [a, b] = this.range(S, this.app.input.c); if (S.flap > .02 && S.fpm > 300) this.sel.spd = 220; else this.sel.spd = Math.round(clamp(S.kias, a, b)); }
  engage(S) {
    const s = this.sel, i = this.app.input; if (!this.at && S.running) { this.speed(S); this.at = true; } this.on = true; this.ref = [i.sa || 0, i.se || 0]; this.touch = 0; this.warned = false; this.f = null; this.phc = S.phi;
    if (this.app.follow && this.dist(S, this.app.follow.rt) < 4000) { this.lat = 'lnav'; this.rt = null; } else { this.lat = 'hdg'; if (!this.own.hdg) s.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; }
    if ((S.fpm > 400 && s.alt > S.msl + 250) || (S.fpm < -400 && s.alt < S.msl - 250)) this.lvl(S); else this.level(S.msl + S.fpm * .06);
  }
  level(ft) { this.ver = 'alt'; this.cap = false; this.hold = ft; }
  lvl(S) { this.ver = 'lvl'; this.up = this.sel.alt > S.msl; this.tgt = this.sel.alt; }
  release(byHand, why) { if (!this.on) return; this.on = false; this.app.input.bk = null; if (!this.at) this.atm = ''; this.app.audio.once('apoff', byHand ? .4 : .55); if (why) this.app.ui.alert(why, 1, 4000); this.say('Autopilot off · You have control', 2200); }
  dist(S, rt) { let b = 1e9; for (let i = 0; i < rt.pts.length; i += 4) b = Math.min(b, Math.hypot(rt.pts[i].x - S.pos.x, rt.pts[i].z - S.pos.z)); return b; }
  // LNAV: rotanın ilerideki bir noktasına yer izine göre döner; yaylarda ve yan rüzgârda çizgide kalır
  lnav(S, V) {
    const rt = this.app.follow?.rt; if (!rt) { this.lat = 'hdg'; this.sel.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; this.say('End of route · Holding heading', 2500); return null; }
    const P = rt.pts, D = (i) => Math.hypot(P[i].x - S.pos.x, P[i].z - S.pos.z), near = (a, b, st) => { let k = a, d = 1e9; for (let i = Math.max(0, a); i < Math.min(P.length, b); i += st) { const q = D(i); if (q < d) { d = q; k = i; } } return [k, d]; };
    if (this.rt !== rt) { this.rt = rt; const g = rt.gates[this.app.follow.i]; let from = 0; if (g) while (from < P.length - 1 && P[from].s < g.s - 4000) from++; this.i = near(from, P.length, 2)[0]; }
    let [i, d] = near(this.i - 6, this.i + 60, 1); if (d > 3000 && (this.nk = (this.nk || 0) + 1) % 60 === 0) [i, d] = near(this.i, P.length, 3); this.i = i; const L1 = clamp(V * 14, 900, 2600); let k = i; const s1 = P[i].s + (d > L1 ? d * .8 : 0); while (k < P.length - 1 && (P[k].s < s1 || D(k) < L1)) k++;
    let ax = P[k].x, az = P[k].z; if (k === P.length - 1) { const r = rt.to, u = (S.pos.x - r.thr.x) * r.dir.x + (S.pos.z - r.thr.z) * r.dir.z + L1; if (u > 0) { ax = r.thr.x + r.dir.x * u; az = r.thr.z + r.dir.z * u; } if (u > L1 + r.len) { this.app.follow = null; return this.lnav(S, V); } }
    const e = wrap180((Math.atan2(ax - S.pos.x, -(az - S.pos.z)) - Math.atan2(S.ve, S.vn)) * R2D) * D2R, L = Math.max(L1 * .8, Math.hypot(ax - S.pos.x, az - S.pos.z)); return clamp(Math.atan(2 * V * V / L * (Math.abs(e) > 1.57 ? Math.sign(e) : Math.sin(e)) / G), -30 * D2R, 30 * D2R);
  }
  step(dt, S, c, inp) {
    if (!plane.ap || !(this.on || this.at)) return; const f = this.f ||= { v: S.kias, t: S.ktas, a: S.theta - Math.asin(clamp(S.fpm / 60 / Math.max(50, S.ktas * 1.688), -1, 1)), vd: 0, gc: null, iq: 0, ip: 0, el: c.elevator, thr: c.throttle, tr: c.trim }, V = Math.max(60, S.ktas * KT), ga = Math.asin(clamp(S.fpm / 60 * FT / V, -1, 1)), lp = (k) => 1 - Math.exp(-dt / k);
    // bırakma koşulları
    if (this.at && Math.abs(c.throttle - f.thr) > 1e-6 && f.at) { this.at = false; this.atm = ''; this.say(this.on ? 'Autothrottle off · You have the throttle' : 'Autothrottle off', 2000); } if (this.at && (S.ground || !S.running)) { this.at = false; this.atm = ''; if (!S.ground) this.app.ui.alert('Autothrottle off', 1, 3500); }
    if (this.on) { const k = inp.sm === 'tilt' ? .55 : inp.sm === 'mouse' ? .35 : .2; let far = 0; [inp.sa || 0, inp.se || 0].forEach((v, i) => { if (this.ref[i] * v <= 0) this.ref[i] = 0; else if (Math.abs(v) < Math.abs(this.ref[i])) this.ref[i] = v; if (Math.abs(v - this.ref[i]) > k) far = 1; }); this.touch = far ? this.touch + dt : 0; const w = S.ground ? '' : S.stallWarn > .3 ? 'Autopilot off: too slow' : Math.abs(S.phi) > .96 ? 'Autopilot off: too much bank' : null;
      if (this.touch > .06 || (f.ap && Math.abs(c.trim - f.tr) > 1e-6)) this.release(true); else if (w !== null) this.release(false, w); }
    if (!this.on) { f.ap = 0; f.ai = f.ec = undefined; } if (!(this.on || this.at)) { this.f = null; return; }
    // süzülmüş ölçümler: hız, hızlanma (kt/s), hücum açısı payı
    f.v += (S.kias - f.v) * lp(.8); { const q = clamp((S.ktas - f.t) / dt, -12, 12); f.vd += (q - f.vd) * lp(1.4); f.vs = (f.vs ?? 0) + (q - (f.vs ?? 0)) * lp(2.2); f.vv = (f.vv ?? S.kias) + (S.kias - (f.vv ?? S.kias)) * lp(1.6); } f.t = S.ktas; f.a += (S.theta - ga - f.a) * lp(1.6);
    const [lo, hi] = this.range(S, c), vt = this.vt = clamp(this.sel.spd, lo, Math.max(lo, hi)), pot = ga + f.vd * KT / G, vdc = clamp((vt - f.v) * .11, -1.6, 1.6); let gc = null;
    if (this.on) {
      // yatay: istenen yatış açısı
      let ph = this.lat === 'lnav' ? this.lnav(S, Math.max(60, S.gs * KT)) : null; if (ph === null) ph = clamp(wrap180(this.sel.hdg - S.psi * R2D - MAGVAR) * D2R * V / G / 8, -25 * D2R, 25 * D2R); this.phc = mv(this.phc, ph, 4.5 * D2R * dt * clamp(Math.abs(ph - this.phc) * R2D / 2.5, .25, 1)); const kq = clamp(220 / Math.max(110, S.kias), .6, 1.7), ep = this.phc - S.phi; if (Math.abs(ep) < .06) f.ip = clamp(f.ip + ep * .12 * dt, -.25, .25); c.aileron = f.ai = mv(f.ai ?? c.aileron, clamp((ep * 1.2 - S.p * 1.05) * kq + f.ip, -.6, .6), 2.5 * dt);
      // dikey: istenen tırmanış açısı
      const gv = (tgt) => { const e = (tgt - S.msl) * FT, a = Math.abs(e); return Math.sign(e) * Math.min(a * .11, Math.sqrt(2 * .065 * G * a)); };
      if (this.ver === 'lvl') { this.altT = (this.altT || 0) - dt; if (this.tgt !== this.sel.alt && this.altT < 0) { this.tgt = this.sel.alt; this.up = this.tgt > S.msl; } gc = clamp(pot - vdc * KT / G, this.up ? .4 * D2R : -7 * D2R, this.up ? 14 * D2R : -.5 * D2R); const vs = gv(this.tgt); if (this.up ? vs < V * Math.sin(ga) && ga > 0 || this.tgt - S.msl < 60 : vs > V * Math.sin(ga) && ga < 0 || S.msl - this.tgt < 60) { this.level(this.tgt); this.cap = true; } }
      if (this.ver === 'alt') { gc = Math.asin(clamp(gv(this.hold) / V, -.12, .12)); if (Math.abs(this.hold - S.msl) < 60) this.cap = false; if (f.v < lo - 6) gc = Math.min(gc, pot - clamp((lo - f.v) * .11, 0, 1.6) * KT / G); }     // itki yetmezse irtifayı değil hızı korur
      f.gc = f.gc === null ? ga : mv(f.gc, gc, .14 * G / V * dt); const th = clamp(f.gc + f.a + (1 / Math.max(.7, Math.cos(S.phi)) - 1) * .06, -10 * D2R, 20 * D2R), ke = clamp((220 / Math.max(110, S.kias)) ** 2, .45, 2.4), et = th - S.theta;
      f.iq = clamp(f.iq + et * .12 * ke * dt, -.3, .3); const el = clamp(-(et * 2.6 - S.qr * 1.7) * ke - f.iq, -.7, .7); c.elevator = f.ec = mv(f.ec ?? c.elevator, el, 2.5 * dt); f.el += (c.elevator - f.el) * lp(1); c.trim = clamp(c.trim + clamp(f.el, -.4, .4) * .12 * dt, -.6, .6); f.tr = c.trim; f.ap = 1; inp.bk = null;
      if (!this.warned && S.agl - plane.sit < 500 && S.fpm < -200 && c.gear) { this.warned = true; this.say('The autopilot does not land. Take over by hand.', 4000); }
    } else f.gc = null;
    if (this.at) { // otomatik gaz: seviye değiştirirken tırmanış gücü ya da rölanti, öteki durumlarda hız
      const h = S.agl - plane.sit; if (h < 27 && S.fpm < 0 && c.gear) { this.atm = 'RETARD'; c.throttle = mv(c.throttle, 0, .3 * dt); } else if (this.on && this.ver === 'lvl') { this.atm = this.up ? 'N1' : 'RETARD'; if (!this.up || f.v < vt + 4) c.throttle = mv(c.throttle, this.up ? .92 : 0, (this.up ? .06 : .11) * dt); } else { this.atm = 'MCP SPD'; const er = (clamp((vt - f.vv) * .1, -1.6, 1.6) - f.vs) * KT / G + (f.gc === null ? 0 : f.gc - ga) * .8; c.throttle = clamp(c.throttle + clamp(er * .75, -.1, .1) * dt, 0, .96); } f.at = 1;
    } else f.at = 0; f.thr = c.throttle;
  }
}
