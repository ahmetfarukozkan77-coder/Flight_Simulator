// JSBSim (WebAssembly) köprüsü. Uçuş fiziğinin tamamı burada, 120 Hz.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { GND } from './airport.js';
import { plane } from './planes.js';
import { E, FT, D2R, N, U, clamp, enu, lerp, llToWorld } from './geo.js';
const DT = 1 / 120, IN = 0.0254, SPIN = 580;

const le = new Vector3(), ln = new Vector3(), lu = new Vector3(), tv = new Vector3();
export class FDM {
  async init() {
    if (!globalThis.createJSBSim) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = './lib/jsbsim.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    this.M = await globalThis.createJSBSim({ locateFile: (f) => './lib/' + f, print: () => {}, printErr: (m) => console.warn('[JSBSim]', m) });
    this._load = this.M.cwrap('jsb_load', 'number', ['string', 'number']);
    this._node = this.M.cwrap('jsb_node', 'number', ['string']);
    return this;
  }
  // Seçili uçağın model dosyalarını sanal diske koyar (172 zaten motorun içinde)
  async prepare(P) { if (!P.files || (this.have ||= new Set()).has(P.id)) return; const M = this.M; await Promise.all(Object.entries(P.files).map(async ([to, f]) => { const r = await fetch(`./fdm/${P.fdm}/${f}`); if (!r.ok) throw new Error(f + ' ' + r.status); const d = new Uint8Array(await r.arrayBuffer()), i = to.lastIndexOf('/'); M.FS_createPath('/jsb', to.slice(0, i), true, true); try { M.FS_unlink('/jsb/' + to); } catch { /* yok */ } M.FS_createDataFile('/jsb/' + to.slice(0, i), to.slice(i + 1), d, true, true, true); })); this.have.add(P.id); }
  // Motoru havada dönerken başlatır: uçağın hareketi dondurulur, marşla devir oturur, sonra serbest bırakılır
  spin(air) { const I = ['rate/rotational', 'rate/translational', 'position/rotational', 'position/translational'].map((k) => 'simulation/integrator/' + k), D = I.map((k) => this.g(k)); if (air) for (const k of I) this.s(k, 0); const t = this.g('fcs/throttle-cmd-norm'), n = air ? SPIN - 420 : 520; this.s('fcs/throttle-cmd-norm', Math.max(t, .15)); this.s('propulsion/starter_cmd', 1); this.M._jsb_step(n); this.s('propulsion/starter_cmd', 0); this.s('fcs/throttle-cmd-norm', t); this.M._jsb_step(420); if (air) I.forEach((k, i) => this.s(k, D[i])); }
  g(p) { return this.M._jsb_get(this.ids[p] ??= this._node(p)); }
  s(p, v) { this.M._jsb_set(this.ids[p] ??= this._node(p), v); }
  // o: lat, lon, groundFt, aglFt, hdg(gerçek), kias, running, pitch, flaps
  reset(o) {
    this.ids = {}; this.acc = 0; this.crashed = null; this.maxG = 1; this.pk = [0, 0, 0];
    if (this._load(plane.fdm, DT) !== 1) throw new Error('Could not load the JSBSim model');
    const s = (p, v) => this.s(p, v), air = o.kias > 0;
    this.groundFt = o.groundFt;
    s('ic/terrain-elevation-ft', o.groundFt); s('ic/lat-geod-deg', o.lat); s('ic/long-gc-deg', o.lon + (air && plane.spin && o.running !== false ? 15.041 / 3600 * SPIN * DT : 0));      // spin() sırasında uçak uzayda donuk kalır, dünya altından döner; bu kadar doğudan başlat
    s('ic/psi-true-deg', o.hdg); s('ic/h-agl-ft', air ? o.aglFt : plane.icAgl); s('ic/theta-deg', air ? (o.pitch ?? 2) : plane.icTheta); s('ic/phi-deg', 0);
    s('ic/vc-kts', o.kias || 0); if (air) s('ic/gamma-deg', o.gamma ?? 0);
    if (o.wind) { const [n, e] = o.wind; s('ic/vw-mag-fps', Math.hypot(n, e)); s('ic/vw-dir-deg', ((Math.atan2(-e, -n) / D2R) + 360) % 360); s('atmosphere/wind-north-fps', n); s('atmosphere/wind-east-fps', e); }
    s('ic/vc-kts', o.kias || 0); if (air) s('ic/gamma-deg', o.gamma ?? 0);
    s('inertia/pointmass-weight-lbs[1]', 0); s('inertia/pointmass-weight-lbs[2]', 0); s('inertia/pointmass-weight-lbs[3]', 0);
    s('propulsion/tank[0]/contents-lbs', o.fuel ?? plane.fuel); s('propulsion/tank[1]/contents-lbs', o.fuel ?? plane.fuel);
    s('propulsion/magneto_cmd', 3);
    if (!plane.fi) { s('propulsion/engine/air-intake-impedance-factor', .15185); s('propulsion/engine/friction-hp', 1.5); s('propulsion/engine/cooling-factor', .514); }
    s(plane.fi ? 'fcs/mixture-cmd-norm' : '/controls/engines/current-engine/mixture', plane.mix(o.groundFt)); if (plane.cs) s('fcs/advance-cmd-norm', 1);
    s('fcs/throttle-cmd-norm', o.throttle ?? 0); s('fcs/flap-cmd-norm', o.flaps ?? 0); if (plane.jet) { const k = o.gear ?? 1; s('gear/gear-cmd-norm', k); s('gear/gear-pos-norm', k); s('fcs/flap-pos-norm', o.flaps ?? 0); s('fcs/pitch-trim-cmd-norm', o.trim ?? 0); s('propulsion/cutoff_cmd', 0); } s('/controls/gear/brake-parking', air ? 0 : 1);
    this.applyWeather(o.weather);
    this.M._jsb_terrain(o.groundFt);
    this.M._jsb_ic();
    if (o.running !== false) { if (plane.spin) this.spin(air); else this.M._jsb_engine_running(); }
    if (plane.jet && o.running !== false) { const t = Math.max(air ? .119 : 0, o.throttle ?? 0); for (const e of ['', '[1]']) { if (plane.fj && e) break; s(`propulsion/engine${e}/n1`, plane.n1 ? plane.n1(t) : 19.76 + 84.24 * t); s(`propulsion/engine${e}/n2`, plane.n2 ? plane.n2(t) : 58.5 + 46.5 * t); } }
    if (!air) { this.M._jsb_step(360); }          // lastikler otursun
    this.starter = 0; this.wasGround = !air; this.read(this.cur = {}); this.prev = { ...this.cur, q: this.cur.q.clone(), pos: this.cur.pos.clone() };
    this.state = this.cur; this.maxG = 1;
  }
  applyWeather(w) {
    if (!w) return;
    this.wx = w;
    this.s('atmosphere/delta-T', (w.tempC - 15 + 0.0019812 * (w.elevFt ?? GND / FT)) * 1.8);
    this.s('atmosphere/P-sl-psf', 2116.22 * (w.qnh / 29.92));
  }
  setWind(n, e, d, turb, w20) { // fps, esilen yön
    this.s('atmosphere/wind-north-fps', n); this.s('atmosphere/wind-east-fps', e); this.s('atmosphere/wind-down-fps', d);
    this.s('atmosphere/turb-type', turb > 0 ? 3 : 0);
    this.s('atmosphere/turbulence/milspec/windspeed_at_20ft_AGL-fps', w20); this.s('atmosphere/turbulence/milspec/severity', turb);
  }
  controls(c) {
    const s = (p, v) => this.s(p, v);
    s('fcs/elevator-cmd-norm', c.elevator); s('fcs/aileron-cmd-norm', clamp(c.aileron + (this.rig ?? plane.rig) + (this.roll || 0), -1, 1)); s('fcs/rudder-cmd-norm', -c.rudder);
    s('fcs/pitch-trim-cmd-norm', plane.fj ? 0 : c.trim); s('fcs/throttle-cmd-norm', c.throttle); s('/controls/engines/current-engine/throttle', c.throttle);
    s('fcs/flap-cmd-norm', c.flaps); s('/controls/gear/brake-left', c.brakeL); s('/controls/gear/brake-right', c.brakeR); s('/controls/gear/brake-parking', c.parking ? 1 : 0);
    s('fcs/stick-force-per-g', c.assist ? 1 : 0);
    const mix = c.mixture < 0 ? plane.mix(this.cur?.densAlt ?? 1250) : c.mixture; s(plane.fi ? 'fcs/mixture-cmd-norm' : '/controls/engines/current-engine/mixture', mix); if (plane.cs) s('fcs/advance-cmd-norm', c.prop ?? 1); this.mix = mix;
    if (!plane.fi) s('propulsion/engine/air-intake-impedance-factor', c.carbHeat ? .475 : .15185);
    if (plane.jet) { s('gear/gear-cmd-norm', c.gear ?? 1); s('fcs/reverser-cmd-norm', c.rev ? 1 : 0); s('fcs/speedbrake-cmd-norm', c.spoiler || c.autoSp ? 1 : 0); s('fcs/spoiler-cmd-norm', c.autoSp ? 1 : 0); s('propulsion/cutoff_cmd', c.magnetos && !(c.starter && (this.cur?.n2 || 0) < 18) ? 0 : 1); if (c.rev && !plane.fj) s('fcs/throttle-cmd-norm', c.revT ?? 1); }
    s('propulsion/magneto_cmd', c.magnetos); s('propulsion/starter_cmd', c.starter ? 1 : 0);
    this.ctl = c;
  }
  // Orijin taşınınca konum ve yönleri yeni eksene göre yeniden okur
  moved() { this.read(this.cur); this.prev.pos.copy(this.cur.pos); this.prev.q.copy(this.cur.q); const S = this.out || this.cur; S.pos.copy(this.cur.pos); S.q.copy(this.cur.q); this.state = S; }
  step(dt, groundFt) {
    this.groundFt = groundFt; this.acc = Math.min(this.acc + dt, .1);
    let n = 0;
    while (this.acc >= DT) {
      this.acc -= DT; n++;
      this.M._jsb_terrain(groundFt);
      if (this.acc < DT) { const p = this.prev; this.prev = this.cur; this.cur = p; const r = this.M._jsb_step(1); if (r !== 1) this.crashed ??= 'Physics error'; this.read(this.cur); }
      else this.M._jsb_step(1);
      for (let i = 0; i < 3; i++) if (this.g(`gear/unit[${i}]/WOW`) > 0) this.pk[i] = Math.max(this.pk[i], this.g(`gear/unit[${i}]/compression-velocity-fps`));
      const nz = Math.abs(this.g('accelerations/Nz')); if (nz > this.maxG) this.maxG = nz;
    }
    const a = this.acc / DT, S = this.out ??= { q: new Quaternion(), pos: new Vector3() };
    const q = S.q, pos = S.pos; Object.assign(S, this.cur); S.q = q.slerpQuaternions(this.prev.q, this.cur.q, a); S.pos = pos.lerpVectors(this.prev.pos, this.cur.pos, a);
    return (this.state = S);
  }
  read(S) {
    const g = (p) => this.g(p);
    S.lat = g('position/lat-geod-deg'); S.lon = g('position/long-gc-deg'); S.msl = g('position/h-sl-ft'); S.agl = g('position/h-agl-ft');
    const ph = S.phi = g('attitude/phi-rad'), th = S.theta = g('attitude/theta-rad'), ps = S.psi = g('attitude/psi-rad');
    const cph = Math.cos(ph), sph = Math.sin(ph), cth = Math.cos(th), sth = Math.sin(th), cps = Math.cos(ps), sps = Math.sin(ps);
    // gövde -> NED -> dünya (x=E, y=-D, z=-N)
    const f = [cth * cps, cth * sps, -sth], r = [sph * sth * cps - cph * sps, sph * sth * sps + cph * cps, sph * cth], d = [cph * sth * cps + sph * sps, cph * sth * sps - sph * cps, cph * cth];
    // Uçağın bulunduğu yerin ufku orijininkinden az da olsa farklıdır (100 km'de 1°). Yönler ECEF üzerinden çevrilir; orijin taşınınca uçak oynamaz.
    enu(S.lat, S.lon, le, ln, lu); const W = (v, k = 1) => { tv.set(0, 0, 0).addScaledVector(ln, v[0] * k).addScaledVector(le, v[1] * k).addScaledVector(lu, -v[2] * k); return new Vector3(tv.dot(E), tv.dot(U), -tv.dot(N)); };
    // model ekseni: x=arka, y=sağ, z=yukarı
    S.q = (S.q || new Quaternion()).setFromRotationMatrix(new Matrix4().makeBasis(W(f, -1), W(r), W(d, -1)));
    const bx = -(plane.vrp[0] - g('inertia/cg-x-in')) * IN, by = (plane.vrp[1] - g('inertia/cg-y-in')) * IN, bz = -(plane.vrp[2] - g('inertia/cg-z-in')) * IN;
    S.pos = llToWorld(S.lat, S.lon, S.msl * FT, S.pos || new Vector3()).add(W(f, bx)).add(W(r, by)).add(W(d, bz));
    S.kias = g('velocities/vc-kts'); S.ktas = g('velocities/vtrue-kts'); S.gs = g('velocities/vg-fps') * .592484; S.fpm = g('velocities/h-dot-fps') * 60;
    S.vn = g('velocities/v-north-fps'); S.ve = g('velocities/v-east-fps'); S.vd = g('velocities/v-down-fps');
    S.alpha = g('aero/alpha-deg'); S.beta = g('aero/beta-deg'); S.p = g('velocities/p-rad_sec'); S.qr = g('velocities/q-rad_sec'); S.r = g('velocities/r-rad_sec'); S.psidot = g('velocities/psidot-rad_sec');
    S.nz = g('accelerations/Nz'); S.ny = g('accelerations/Ny');
    S.rpm = g('propulsion/engine/engine-rpm'); S.running = g('propulsion/engine/set-running') > 0; S.hp = g('propulsion/engine/power-hp');
    S.oilT = g('propulsion/engine/oil-temperature-degF'); S.oilP = g('propulsion/engine/oil-pressure-psi'); S.ff = g('propulsion/engine/fuel-flow-rate-pps'); if (plane.cs) { S.map = g('propulsion/engine/map-inhg'); S.egt = g('propulsion/engine/egt-degF'); S.cht = g('propulsion/engine/cht-degF'); }
    if (plane.jet) { S.n1 = g('propulsion/engine/n1'); S.n1b = g('propulsion/engine[1]/n1'); S.n2 = g('propulsion/engine/n2'); S.hp = Math.max(0, g('propulsion/engine/thrust-lbs')); S.rpm = S.n1 * 25; S.egt = S.running ? 320 + 5.6 * S.n1 : 15; S.gear = g('gear/gear-pos-norm'); S.rev = g('fcs/reverser-pos-norm'); S.spd = g('fcs/speedbrake-pos-norm'); S.gsp = g('fcs/spoiler-pos-norm'); S.mach = g('velocities/mach'); S.spL = [g('fcs/spoilers-23-pos') / 33, g('fcs/spoilers-45-pos') / 38]; S.spR = [g('fcs/spoilers-1011-pos') / 33, g('fcs/spoilers-89-pos') / 38]; } else S.gear = 1;
    S.fuelL = g('propulsion/tank[0]/contents-lbs') / 6.02; S.fuelR = g('propulsion/tank[1]/contents-lbs') / 6.02;
    S.wow = [g('gear/unit[0]/WOW') > 0, g('gear/unit[1]/WOW') > 0, g('gear/unit[2]/WOW') > 0]; S.con = [0, 0, 0]; for (let i = 3; i < 13; i++) S.con[i] = g(`contact/unit[${i}]/WOW`) > 0 ? 1 : 0; S.ground = S.wow[0] || S.wow[1] || S.wow[2] || !!(S.con[6] || S.con[7] || S.con[8]);
    S.comp = [g('gear/unit[0]/compression-ft'), g('gear/unit[1]/compression-ft'), g('gear/unit[2]/compression-ft')]; S.steer = g('fcs/steer-pos-deg'); S.wheel = g('gear/unit[1]/wheel-speed-fps');
    if (plane.fj) { S.n1b = S.n1; const a = g('fcs/throttle-pos-norm'); S.ab = S.running && S.n2 > 96 ? clamp(a - 1, 0, 1) : 0; S.egt = S.running ? 300 + 4.6 * S.n2 + 90 * S.ab : 15; }
    S.elev = g('fcs/elevator-pos-norm'); S.ailL = g('fcs/left-aileron-pos-norm'); S.ailR = g('fcs/right-aileron-pos-norm'); S.rud = g('fcs/rudder-pos-norm'); S.flap = g('fcs/flap-pos-norm');
    if (plane.fj) { const f = g('fcs/tef-control'); S.flap = clamp(f, 0, 1); S.lef = g('fcs/lef-pos-deg'); S.stL = g('fcs/dht-left-pos-rad'); S.stR = g('fcs/dht-right-pos-rad'); S.fpL = g('fcs/left-flaperon-norm'); S.fpR = g('fcs/right-flaperon-norm'); }
    S.densAlt = g('atmosphere/density-altitude'); S.weight = g('inertia/weight-lbs'); S.weather = this.wx;
    const wn = g('atmosphere/total-wind-north-fps'), we = g('atmosphere/total-wind-east-fps'); S.windN = wn; S.windE = we;
    return S;
  }
}
