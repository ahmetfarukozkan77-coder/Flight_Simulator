// 737 otopilotu: HDG SEL, LNAV, ALT HOLD, LVL CHG, APP (ILS ile yaklaşma ve iniş) ve hız tutan otomatik gaz.
// Kumandaları input.update'ten sonra, uçuş modelinden önce yazar. Pilot kumandaya dokununca bırakır.
import { FT, R2D, D2R, MAGVAR, clamp, wrap180, wrap360 } from './geo.js';
import { plane } from './planes.js';
import { ils } from './ils.js';
const G = 9.81, KT = .5144, mv = (v, t, r) => v + clamp(t - v, -r, r), SL = 3 * D2R, LIM = { spd: [110, 340], alt: [100, 41000] };
export class Autopilot {
  constructor(app) { this.app = app; this.sel = { spd: 220, hdg: 360, alt: 5000 }; this.off(); }
  off() { this.on = this.at = false; this.lat = 'hdg'; this.ver = 'alt'; this.atm = ''; this.hold = 0; this.rt = null; this.cap = false; this.warned = false; this.app1 = false; this.fl = 0; this.high = 0; this.cfg = 0; this.vn = false; }
  // Yeni uçuş: pencereler rotaya ve uçağın durumuna göre dolar, dokunulmamış değerler devreye girerken o anki uçuşa eşitlenir
  reset(S, rt) { this.off(); this.own = {}; this.f = null; if (!S || !plane.ap) return; const m = wrap360(S.psi * R2D + MAGVAR); this.sel.hdg = Math.round(m) % 360 || 360; this.sel.spd = S.ground ? 220 : Math.round(clamp(S.kias, 130, 320)); this.sel.alt = rt?.cruise ? Math.round(rt.cruise / 100) * 100 : S.ground ? Math.ceil((S.msl + 4000) / 1000) * 1000 : Math.round(S.msl / 100) * 100; }
  // Uçağın o anki flap, takım ve ağırlığına göre izin verilen hız aralığı
  range(S, c) { const vs = plane.vs(S.flap) * Math.sqrt((S.weight || 125000) / 125000); return [vs * 1.24, Math.min(plane.v.vne - 6, plane.vfe(Math.max(c.flaps, S.flap)) - 4, c.gear || S.gear > .02 ? plane.v.gear - 6 : 999)]; }
  say(t, ms = 1700) { this.app.ui.msg(t, ms); }
  ready(what) { const S = this.app.S; if (!plane.ap) { this.say('This aircraft has no autopilot'); return false; } if (S.ground) { this.say(`${what} works in the air`); return false; } if (what === 'Autopilot' && !this.on && S.agl - plane.sit < 400) { this.say('Climb above 400 ft first'); return false; } if (what !== 'Autopilot' && !S.running) { this.say('The engines are off'); return false; } return true; }
  // ILS'i olan varış pisti
  rw() { const a = this.app; return a.follow?.rt.to || (a.opt.mode === 'landing' && !a.ms.on ? a.rw : null); }
  // k: cmd, at, hdg, lnav, alt, lvl, app veya spd/hdg/alt + '+'/'-' (n: adım çarpanı)
  event(k, n = 1) {
    const S = this.app.S, s = this.sel; if (/[+-]$/.test(k)) { if (!plane.ap) return; const w = k.slice(0, -1).replace('sel', ''), d = (k.endsWith('+') ? 1 : -1) * n; this.own[w] = 1; if (w === 'spd' && this.ver === 'gs') this.own.spd2 = 1; if (w === 'hdg') s.hdg = wrap360(Math.round(s.hdg + d)) || 360; else if (w === 'spd') s.spd = clamp(Math.round(s.spd + d), ...LIM.spd); else { s.alt = clamp(Math.round(s.alt / 100 + d) * 100, ...LIM.alt); this.altT = 1; } return; }
    const snd = () => this.app.audio.once('click', .4);
    if (k === 'at') { if (this.at) { this.at = false; this.atm = ''; snd(); this.say('Autothrottle off'); return; } if (!this.ready('Autothrottle')) return; this.speed(S); this.at = true; snd(); this.say(`Autothrottle ${s.spd} kt`); return; }
    if (k === 'vnav') { if (this.vn) { this.vn = false; snd(); this.say('VNAV off · Set the altitude yourself'); return; } if (!this.app.follow) { this.say('Plan a route with a destination first', 2200); return; } if (!this.ready('Autopilot')) return; if (!this.on) this.engage(S); if (this.lat !== 'lnav') { this.lat = 'lnav'; this.rt = null; } this.vn = true; this.own.spd2 = 0; this.at = true; this.app1 = false; snd(); this.say('VNAV · Flies the route altitude and speed', 2500); return; }
    if (['alt', 'lvl', 'hdg'].includes(k)) this.vn = false;
    if (k === 'cmd' && this.on) { this.release(true); return; }
    if (k === 'lnav' && this.on && this.lat === 'lnav') k = 'hdg'; if (k === 'lnav' && plane.ap && !this.app.follow) { this.say('Plan a route with a destination first', 2200); return; }
    if (k === 'app' && this.on && (this.app1 || this.ver === 'gs' || this.lat === 'loc')) { this.cancel(S); snd(); this.say('Approach mode off'); return; } if (k === 'app' && plane.ap && !this.rw()) { this.say('Plan a route with a destination runway first', 2200); return; }
    if (!this.ready('Autopilot')) return; const was = this.on; if (!was) this.engage(S); snd();
    if (k === 'app') { this.app1 = true; this.high = 0; this.say(`Approach armed · ILS ${this.rw().id}`, 2200); return; } if (k !== 'cmd' && (this.lat === 'loc' || this.ver === 'gs')) { this.cancel(S); if (k === 'lvl' && s.alt > S.msl + 150) { this.lvl(S); this.say('Go around · Raise the gear, flaps up in steps', 3000); return; } } if (k === 'hdg') { if (!this.own.hdg) s.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; this.lat = 'hdg'; } else if (k === 'lnav') { this.lat = 'lnav'; this.rt = null; } else if (k === 'alt') this.level(S.msl + S.fpm * .06); else if (k === 'lvl') { if (Math.abs(s.alt - S.msl) < 150) { this.level(s.alt); this.say('Set a new altitude first, then press LVL CHG', 2200); return; } this.lvl(S); }
    this.say(was ? { hdg: `Heading ${String(s.hdg).padStart(3, '0')}°`, lnav: 'Following the route', alt: `Holding ${Math.round(this.hold / 10) * 10} ft`, lvl: `${s.alt > S.msl ? 'Climbing' : 'Descending'} to ${s.alt.toLocaleString('en-US')} ft` }[k] : 'Autopilot on');
  }
  speed(S) { if (this.own.spd) return; const [a, b] = this.range(S, this.app.input.c); if (S.flap > .02 && S.fpm > 300) this.sel.spd = 220; else this.sel.spd = Math.round(clamp(S.kias, a, b)); }
  engage(S) {
    const s = this.sel, i = this.app.input; if (!this.at && S.running) { this.speed(S); this.at = true; } this.on = true; this.ref = [i.sa || 0, i.se || 0]; this.touch = 0; this.warned = false; this.f = null; this.phc = S.phi;
    if (this.app.follow && this.dist(S, this.app.follow.rt) < 6000) { this.lat = 'lnav'; this.rt = null; } else { this.lat = 'hdg'; if (!this.own.hdg) s.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; }
    if ((S.fpm > 400 && s.alt > S.msl + 250) || (S.fpm < -400 && s.alt < S.msl - 250)) this.lvl(S); else this.level(S.msl + S.fpm * .06);
  }
  // Yaklaşmada rüzgâr payı: karşı rüzgârın yarısı ve hamle farkı, en çok 10 kt. Yere yaklaşınca kesilen rüzgâr uçağı çökertmesin
  gust() { const w = this.app.wx, r = this.rw(); if (!w || !r) return 0; return clamp((w.wind || 0) * Math.max(0, Math.cos((w.windDir - r.hdg) * D2R)) / 2 + Math.max(0, (w.gust || 0) - w.wind) - 3, 0, 10); }
  // APP'i bırakır: pist yönünü ve o anki irtifayı korur
  // Rotada inişten önceki dönüşler bitmeden yaklaşma hattına geçilmez
  early(rt) { return !!rt?.sA && !!rt.pts[this.i] && rt.pts[this.i].s < rt.sA - 250; }
  cancel(S) { this.app1 = false; this.fl = 0; if (this.f) this.f.push = 0; if (this.lat === 'loc') { this.lat = 'hdg'; this.sel.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; } if (this.ver === 'gs') this.level(S.msl + S.fpm * .06); }
  // VNAV: tırmanış, seyir ve alçalmayı rotadan alır; hızı da ayarlar. Alçalma mavi karelerle aynı 3° hattındadır.
  vnav(S, V) {
    const rt = this.app.follow?.rt, loc = this.lat === 'loc' && this.A?.d > 0; if (!rt || (this.lat !== 'lnav' && !loc) || !rt.pts[this.i]) return; const s = this.sel, left = loc ? this.A.d : rt.len - rt.pts[this.i].s, e = rt.to.elevFt, prof = (d) => Math.max(e + (loc ? 700 : 2200), e + (d + 300) * Math.tan(SL) / FT), p = prof(left - V * 7), cr = rt.cruise, down = p < Math.min(cr, S.msl + 150) - 60 || this.dn;
    if (down) { if (!this.dn) { this.dn = true; this.say(`Top of descent · ${rt.to.id} ${Math.round(left / 1852)} NM`, 3500); } const h = Math.min(p, Math.max(this.hold && this.ver === 'alt' ? this.hold : S.msl, S.msl)); if (!loc) s.alt = Math.max(100, Math.round(prof(0) / 100) * 100); this.ver = 'alt'; this.cap = true; this.hold = h; }
    else { this.dn = false; if (Math.abs(s.alt - cr) > 50) s.alt = Math.round(cr / 100) * 100; if (this.ver !== 'lvl' && S.msl < cr - 250) this.lvl(S); }
    const mach = S.mach > .4 ? S.kias * .775 / S.mach : 300, hi = down ? 280 : 290; let v = S.msl < 10200 ? (S.flap > .02 && !down ? 210 : 250) : Math.min(hi, mach); if (down || left < 60000) v = Math.min(v, left < 13000 && S.flap > .5 ? 145 : left < 22000 ? 175 : left < 36000 ? 200 : left < 60000 ? 230 : 999); if (rt.pts[this.i].sl && !loc) v = Math.min(v, 220); if (rt.pts[this.i].rq && !loc) v = Math.min(v, Math.max(200, Math.sqrt(G * rt.pts[this.i].rq * .42) / KT * S.kias / Math.max(80, S.gs)));   // dönüşte yatış 23 dereceyi geçmesin (arkadan rüzgârda da) s.spd = Math.round(v);
    if (left < 45000 && !this.app1 && this.lat === 'lnav' && this.rw() && !this.early(rt)) { this.app1 = true; this.say(`Approach armed · ILS ${rt.to.id} · Prepare gear and flaps`, 5000); }
  }
  level(ft) { this.ver = 'alt'; this.cap = false; this.hold = ft; }
  lvl(S) { this.ver = 'lvl'; this.up = this.sel.alt > S.msl; this.tgt = this.sel.alt; }
  release(byHand, why) { if (!this.on) return; this.on = false; this.app.input.bk = null; if (!this.at) this.atm = ''; this.app.audio.once('apoff', byHand ? .4 : .55); if (why) this.app.ui.alert(why, 1, 4000); this.say('Autopilot off · You have control', 2200); }
  dist(S, rt) { let b = 1e9; const n = rt.long ? this.app.follow.rt.gates[Math.min(this.app.follow.i, rt.gates.length - 1)]?.i || 0 : 0; for (let i = Math.max(0, n - 200); i < (rt.long ? Math.min(rt.pts.length, n + 200) : rt.pts.length); i += rt.long ? 1 : 4) b = Math.min(b, Math.hypot(rt.pts[i].x - S.pos.x, rt.pts[i].z - S.pos.z)); return b; }
  // LNAV: rotanın ilerideki bir noktasına yer izine göre döner; yaylarda ve yan rüzgârda çizgide kalır
  lnav(S, V) {
    const rt = this.app.follow?.rt; if (!rt) { this.lat = 'hdg'; this.sel.hdg = Math.round(wrap360(S.psi * R2D + MAGVAR)) || 360; this.say('End of route · Holding heading', 2500); return null; }
    const P = rt.pts, D = (i) => Math.hypot(P[i].x - S.pos.x, P[i].z - S.pos.z), near = (a, b, st) => { let k = a, d = 1e9; for (let i = Math.max(0, a); i < Math.min(P.length, b); i += st) { const q = D(i) + (b - a > 80 && rt.tp ? Math.abs(P[i].m - S.msl * FT) * .3 : 0); if (q < d) { d = q; k = i; } } return [k, d]; };
    if (this.rt !== rt) { this.rt = rt; const g = rt.gates[this.app.follow.i]; let from = 0; if (g) while (from < P.length - 1 && P[from].s < g.s - 9000) from++; this.i = near(from, rt.long ? Math.min(P.length, from + 200) : P.length, rt.long ? 1 : 2)[0]; }
    let [i, d] = near(this.i - 6, this.i + 60, 1); if (d > (rt.long ? 9000 : 3000) && (this.nk = (this.nk || 0) + 1) % 60 === 0) [i, d] = near(this.i, rt.long ? Math.min(P.length, this.i + 300) : P.length, 3); this.i = i; const L1 = clamp(V * 14, 900, rt.long && P[i].k === 'e' ? 7000 : 2600); let k = i; const s1 = P[i].s + (d > L1 ? d * .8 : 0); while (k < P.length - 1 && (P[k].s < s1 || D(k) < L1)) k++;
    let ax = P[k].x, az = P[k].z; if (k === P.length - 1) { const r = rt.to, u = (S.pos.x - r.thr.x) * r.dir.x + (S.pos.z - r.thr.z) * r.dir.z + L1; if (u > 0 && !r.far) { ax = r.thr.x + r.dir.x * u; az = r.thr.z + r.dir.z * u; } if (u > L1 + r.len) { this.app.follow = null; return this.lnav(S, V); } }
    const e = wrap180((Math.atan2(ax - S.pos.x, -(az - S.pos.z)) - Math.atan2(S.ve, S.vn)) * R2D) * D2R, L = Math.max(L1 * .8, Math.hypot(ax - S.pos.x, az - S.pos.z)); const lim = (rt.sA ? 30 : 25) * D2R; return clamp(Math.atan(2 * V * V / L * (Math.abs(e) > 1.57 ? Math.sign(e) : Math.sin(e)) / G), -lim, lim);
  }
  // APP: önce pist eksenini, sonra süzülüş hattını yakalar. Yakalayana kadar eldeki kipler sürer
  approach(S, V) {
    const rw = this.rw(), L = ils(S, rw, this.il ||= {}); if (!rw || (!L.locOk && !S.ground && this.fl < 1)) { if (this.lat === 'loc' || this.ver === 'gs') { this.cancel(S); this.say('ILS signal lost · Holding heading and altitude', 3500); } return null; }
    const x = S.pos.x - rw.thr.x, z = S.pos.z - rw.thr.z, d = -(x * rw.dir.x + z * rw.dir.z), off = x * rw.right.x + z * rw.right.z, h = (S.msl - plane.sit - rw.elevFt) * FT, A = this.A ||= {}; A.rw = rw; A.d = d; A.off = off; A.h = d > 0 ? h : (S.agl - plane.sit) * FT; A.vo = (S.ve * rw.right.x - S.vn * rw.right.z) * FT; A.e = h - Math.tan(SL) * (d + 300);
    if (this.lat !== 'loc' && L.locOk && d > 600 && !(this.lat === 'lnav' && this.early(this.app.follow?.rt))) { const tk = Math.abs(wrap180((Math.atan2(S.ve, S.vn)) * R2D - rw.hdg)), R = V * V / (G * .37); if (tk < 100 && Math.abs(off) < Math.max(60, Math.abs(L.loc) < .25 ? 1e9 : 0, off * A.vo < 0 ? R * (1 - Math.cos(tk * D2R)) * 1.25 + V * 3 : 0)) { this.lat = 'loc'; this.say('On the localizer', 1700); } }
    if (this.lat === 'loc' && this.ver !== 'gs' && L.gsOk && d > 900) { if (Math.abs(L.gs) < .22 || (L.gs < 0 && this.ver === 'lvl' && !this.up && L.gs > -.5)) { this.ver = 'gs'; this.app1 = false; this.fl = 0; this.say(S.flap < .6 || S.gear < .9 ? 'On the glide path · Gear down, flaps 30, speed 140' : 'On the glide path', 3500); } else if (L.gs < -.6 && !this.high && this.ver === 'alt') { this.high = 1; this.say('Above the glide path · Descend with LVL CHG to catch it', 4000); } }
    return A;
  }
  step(dt, S, c, inp) {
    if (!plane.ap || !(this.on || this.at)) return; const f = this.f ||= { v: S.kias, t: S.ktas, a: S.theta - Math.asin(clamp(S.fpm / 60 / Math.max(50, S.ktas * 1.688), -1, 1)), vd: 0, gc: null, iq: 0, ip: 0, el: c.elevator, thr: c.throttle, tr: c.trim }, V = Math.max(60, S.ktas * KT), ga = Math.asin(clamp(S.fpm / 60 * FT / V, -1, 1)), lp = (k) => 1 - Math.exp(-dt / k);
    // bırakma koşulları
    if (this.at && Math.abs(c.throttle - f.thr) > 1e-6 && f.at) { this.at = false; this.atm = ''; this.say(this.on ? 'Autothrottle off · You have the throttle' : 'Autothrottle off', 2000); } if (this.at && (S.ground || !S.running)) { this.at = false; this.atm = ''; if (!S.ground) this.app.ui.alert('Autothrottle off', 1, 3500); }
    if (this.on) { const k = inp.sm === 'tilt' ? .55 : inp.sm === 'mouse' ? .35 : .2; let far = 0; [inp.sa || 0, inp.se || 0].forEach((v, i) => { if (this.ref[i] * v <= 0) this.ref[i] = 0; else if (Math.abs(v) < Math.abs(this.ref[i])) this.ref[i] = v; if (Math.abs(v - this.ref[i]) > k) far = 1; }); this.touch = far ? this.touch + dt : 0; const w = S.ground && this.ver !== 'gs' ? '' : S.stallWarn > .3 ? 'Autopilot off: too slow' : Math.abs(S.phi) > .96 ? 'Autopilot off: too much bank' : null;
      if (this.touch > .06 || (f.ap && Math.abs(c.trim - f.tr) > 1e-6)) this.release(true); else if (w !== null) this.release(false, w); }
    if (!this.on) { f.ap = 0; f.ai = f.ec = undefined; } if (!(this.on || this.at)) { this.f = null; return; }
    // süzülmüş ölçümler: hız, hızlanma (kt/s), hücum açısı payı
    f.v += (S.kias - f.v) * lp(.8); { const q = clamp((S.ktas - f.t) / dt, -12, 12); f.vd += (q - f.vd) * lp(1.4); f.vs = (f.vs ?? 0) + (q - (f.vs ?? 0)) * lp(2.2); f.vv = (f.vv ?? S.kias) + (S.kias - (f.vv ?? S.kias)) * lp(1.6); } f.t = S.ktas; f.a += (S.theta - ga - f.a) * lp(1.6);
    const [lo, hi] = this.range(S, c), vt = this.vt = clamp(this.sel.spd + (this.on && this.ver === 'gs' ? this.gust() : 0), lo, Math.max(lo, hi)), pot = ga + f.vd * KT / G, vdc = clamp((vt - f.v) * .11, -1.6, 1.6); let gc = null;
    if (this.on) {
      // yatay: istenen yatış açısı
      const Vg = Math.max(55, S.gs * KT), A = this.app1 || this.lat === 'loc' || this.ver === 'gs' ? this.approach(S, Vg) : null, gs = this.ver === 'gs' && A; if (gs && this.ground(dt, S, c, f, A)) return;
      let ph = this.lat === 'lnav' ? this.lnav(S, Math.max(60, S.gs * KT)) : null; if (this.lat === 'loc' && A) { const w = gs ? .17 : .13, z = 1.1, m = (gs ? A.h < 20 ? 7 : 20 : 23) * D2R; if (Math.abs(A.off) < 60) f.oi = clamp((f.oi || 0) + A.off * w * w * .06 * dt, -.5, .5); ph = clamp(Math.atan((2 * z * w * (clamp(-A.off * w / (2 * z), -.55 * Vg, .55 * Vg) - A.vo) - (f.oi || 0)) / G), -m, m); } if (ph === null) ph = clamp(wrap180(this.sel.hdg - S.psi * R2D - MAGVAR) * D2R * V / G / 8, -25 * D2R, 25 * D2R); this.phc = mv(this.phc, ph, (gs ? 6.5 : 4.5) * D2R * dt * clamp(Math.abs(ph - this.phc) * R2D / 2.5, gs ? .6 : .25, 1)); const kq = clamp(220 / Math.max(110, S.kias), .6, 1.7), ep = this.phc - S.phi; if (Math.abs(ep) < .06) f.ip = clamp(f.ip + ep * .12 * dt, -.25, .25); c.aileron = f.ai = mv(f.ai ?? c.aileron, clamp((ep * 1.2 - S.p * 1.05) * kq + f.ip, -.6, .6), 2.5 * dt);
      // dikey: istenen tırmanış açısı
      if (this.vn) { if (this.ver !== 'gs') this.vnav(S, V); else if (!this.own.spd2) this.sel.spd = S.flap > .5 && c.gear ? 145 : 175; }
      const gv = (tgt) => { const e = (tgt - S.msl) * FT, a = Math.abs(e); return Math.sign(e) * Math.min(a * .11, Math.sqrt(2 * .065 * G * a)); };
      if (this.ver === 'lvl') { this.altT = (this.altT || 0) - dt; if (this.tgt !== this.sel.alt && this.altT < 0) { this.tgt = this.sel.alt; this.up = this.tgt > S.msl; } gc = clamp(pot - vdc * KT / G, this.up ? .4 * D2R : -7 * D2R, this.up ? 14 * D2R : -.5 * D2R); const vs = gv(this.tgt); if (this.up ? vs < V * Math.sin(ga) && ga > 0 || this.tgt - S.msl < 60 : vs > V * Math.sin(ga) && ga < 0 || S.msl - this.tgt < 60) { this.level(this.tgt); this.cap = true; } }
      if (this.ver === 'alt') { gc = Math.asin(clamp(gv(this.hold) / V, -.12, .12)); if (Math.abs(this.hold - S.msl) < 60) this.cap = false; if (f.v < lo - 6) gc = Math.min(gc, pot - clamp((lo - f.v) * .11, 0, 1.6) * KT / G); }     // itki yetmezse irtifayı değil hızı korur
      const vz = S.fpm / 60 * FT; f.az = (f.az ?? 0) + (clamp((vz - (f.vz ?? vz)) / dt, -12, 12) - (f.az ?? 0)) * lp(.22); f.vz = vz; let flare = null;
      if (gs) { // süzülüş hattı, 50 feet'te palye; hamle uçağı bastırırsa palye daha yüksekte başlar
        let vs = -Vg * Math.tan(SL) - clamp(A.e * .14, -3.2, 3.2); const hf = A.h / FT, q = -(Math.max(0, hf) / 5.4 + 1.8) * FT; if (!this.fl && (hf < 58 || (hf < 130 && vz < q - .3))) this.fl = 1; if (this.fl) { vs = Math.max(vs, q); flare = clamp((vs - vz) * 1.3 - vz * .2 * (vz < 0 ? 1 : 0), hf > 20 ? -2.2 : -.6, 6); } gc = Math.asin(clamp((vs + (this.fl ? clamp(vs - vz, -1, 4) * 1.15 : 0)) / V, -.12, .08));
        if (!this.cfg && hf < 1000 && (S.flap < .6 || c.gear < 1)) { this.cfg = 1; this.app.ui.alert(c.gear < 1 ? 'Gear is up' : 'Flaps are not set for landing', 1, 5000); }
      }
      f.gc = f.gc === null ? ga : mv(f.gc, gc, (gs && this.fl ? .4 : .14) * G / V * dt); const th = flare !== null ? clamp(S.theta + clamp((flare - f.az) / 32, -.05, .12), -3 * D2R, 8 * D2R) : clamp(f.gc + f.a + (1 / Math.max(.7, Math.cos(S.phi)) - 1) * .06, -10 * D2R, 20 * D2R), ke = clamp((220 / Math.max(110, S.kias)) ** 2, .45, 2.4), et = th - S.theta;
      f.iq = clamp(f.iq + et * .12 * ke * dt, -.3, .3); const el = clamp(-(et * 2.6 - S.qr * 1.7) * ke - f.iq, flare !== null ? -.95 : -.7, .7); c.elevator = f.ec = mv(f.ec ?? c.elevator, el, (flare !== null ? 4 : 2.5) * dt); f.el += (c.elevator - f.el) * lp(1); c.trim = clamp(c.trim + clamp(f.el, -.4, .4) * .12 * dt, -.6, .6); f.tr = c.trim; f.ap = 1; inp.bk = null;
      if (!gs && !(this.ver === 'lvl' && this.up) && !this.warned && S.agl - plane.sit < 500 && S.fpm < -200 && c.gear) { this.warned = true; this.say('Not on the ILS · Press APP, or take over by hand', 4000); }
    } else f.gc = null;
    if (this.at) { // otomatik gaz: seviye değiştirirken tırmanış gücü ya da rölanti, öteki durumlarda hız
      const h = this.on && this.ver === 'gs' && this.A ? this.A.h / FT : S.agl - plane.sit; const sink = this.on && this.ver === 'gs' && this.fl === 1 ? -S.fpm / 60 - (Math.max(0, h) / 5.4 + 1.8) : 0; if (sink > 3 && h > 6) { this.atm = 'MCP SPD'; f.push = 1; c.throttle = mv(c.throttle, .72, .3 * dt); } else if ((h < 27 || (f.push && this.fl === 1 && this.ver === 'gs' && sink < 1 && f.v > vt - 6)) && S.fpm < 0 && c.gear) { this.atm = 'RETARD'; c.throttle = mv(c.throttle, 0, .3 * dt); } else if (this.on && this.ver === 'lvl') { this.atm = this.up ? 'N1' : 'RETARD'; if (!this.up || f.v < vt + 4) c.throttle = mv(c.throttle, this.up ? .92 : 0, (this.up ? .06 : .11) * dt); } else { this.atm = 'MCP SPD'; const er = (clamp((vt - f.vv) * .1, -1.6, 1.6) - f.vs) * KT / G + (f.gc === null ? 0 : f.gc - ga) * .8; c.throttle = clamp(c.throttle + clamp(er * .75, -.1, .1) * dt, 0, .96); } f.at = 1;
    } else f.at = 0; f.thr = c.throttle;
  }
  // Teker değdikten sonra: burnu yavaşça indirir, pist ekseninde tutar. 40 kt altında bırakır. true: havadaki kumanda çalışmasın
  ground(dt, S, c, f, A) {
    const main = S.wow?.[1] || S.wow?.[2]; if (main) this.fl = 2; const al = wrap180(A.rw.hdg - S.psi * R2D) * D2R; if (this.fl < 2) { if (this.fl && A.h < 7) c.rudder = f.ru = mv(f.ru ?? c.rudder, clamp(al * 2.2 - S.r * 1.2, -.7, .7), 1.2 * dt); return false; }
    const v = Math.max(8, S.gs * KT), both = S.wow?.[1] && S.wow?.[2], q = f.rq = mv(f.rq || 0, both ? 1 : 0, dt / (both ? 1.5 : .3)), e = clamp(-(A.off * .035 + A.vo * .10), -.12, .12) * q + al; f.ri = both ? clamp((f.ri || 0) + e * .5 * dt, -.3, .3) : 0; c.rudder = f.ru = mv(f.ru ?? c.rudder, clamp((e * 3 + f.ri - S.r * 2.6) * clamp(60 / v, .7, 2), -1, 1), 4 * dt); c.aileron = f.ai = mv(f.ai ?? 0, clamp(-S.phi * 2.4 - S.p * .8, -.45, .45), 2.5 * dt); const th = S.theta * R2D; c.elevator = f.ec = mv(f.ec ?? 0, S.wow?.[0] ? .12 : both ? clamp(.02 + (-1.6 - S.qr * R2D) * -.05, -.35, .3) : clamp(.05 + S.qr * 1.5, -.1, .15), .8 * dt); this.phc = 0; f.gc = null; f.tr = c.trim; f.ap = 1; inpFree(this.app.input);
    if (this.at) { this.atm = 'RETARD'; c.throttle = f.thr = mv(c.throttle, 0, .5 * dt); if (c.throttle < .01) { this.at = false; this.atm = ''; } } f.thr = c.throttle; if (!this.told) { this.told = 1; this.say(this.app.input.padSeen ? 'Touchdown · Hold B for reverse, X to brake' : 'Touchdown · Hold Ctrl for reverse, B to brake', 3500); }
    if (S.gs < 40) { this.told = 0; this.release(true); } return true;
  }
}
const inpFree = (i) => { i.bk = null; i.hold = null; };
