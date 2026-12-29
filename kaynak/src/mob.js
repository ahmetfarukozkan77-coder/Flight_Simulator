// Telefon: jiroskopla yönlendirme, dokunmatik düğmeler, ekranın yan tutulması ve uyumaması
import { clamp } from './geo.js';
import { plane, thrText } from './planes.js';
const q = new URLSearchParams(location.search).get('mobile'), mm = (s) => { try { return matchMedia(s).matches; } catch { return false; } };
export const MOB = q === '1' || (q !== '0' && mm('(hover: none) and (pointer: coarse)'));
export const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1);
export const APP = !!navigator.standalone || mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)');
const D = Math.PI / 180, FULL = { low: 38, mid: 27, high: 18 };
export class Tilt {
  constructor() { this.on = false; this.t = 0; this.p = this.r = 0; this.p0 = .9; this.r0 = 0; this.s = null; this.denied = false; this.h = (e) => this.read(e); }
  get live() { return this.on && this.t > 0; }
  // iOS izni yalnızca bir dokunuşun içinde sorulabilir
  async ask() { const O = window.DeviceOrientationEvent; if (!O) return false; if (typeof O.requestPermission === 'function') { let a; try { a = await O.requestPermission(); } catch { return false; } if (a !== 'granted') { this.denied = true; return false; } } this.denied = false; if (!this.on) { this.on = true; addEventListener('deviceorientation', this.h); } return true; }
  // Yerçekiminin tersi (yukarı) yönü telefon ekseninde bulunur, sonra ekranın o anki yönüne çevrilir
  read(e) {
    if (e.beta == null || e.gamma == null) return; const b = e.beta * D, g = e.gamma * D, x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g), a = (window.orientation ?? screen.orientation?.angle ?? 0) * D, c = Math.cos(a), s = Math.sin(a), ux = x * c - y * s, uy = x * s + y * c;
    const r = Math.asin(clamp(-ux, -1, 1)), h = Math.hypot(ux, uy), p = h < .05 && z > 0 ? Math.PI / 2 : Math.atan2(z, uy < 0 && z < .2 ? -h : h), n = performance.now(), k = this.t ? 1 - Math.exp(-(n - this.t) / 45) : 1; this.r += (r - this.r) * k; this.p += (p - this.p) * k; this.t = n;
  }
  center() { this.p0 = clamp(this.p, -.6, 1.6); this.r0 = clamp(this.r, -.35, .35); }
  // [yatış, burun]: sağa yatırınca +, telefonun üst kenarını kendine çekince +
  stick(sens, inv) { const f = (FULL[sens] || FULL.mid) * D, z = 1.4 * D, dz = (v) => Math.abs(v) < z ? 0 : v - Math.sign(v) * z, cu = (v) => { v = clamp(v, -1, 1); return v * (.5 + .5 * v * v); }; return [cu(dz(this.r - this.r0) / f), cu(dz(this.p0 - this.p) / (f * .85)) * (inv ? -1 : 1)]; }
}
const I = { cam: '<path d="M4 8h3l2-2h6l2 2h3v10H4z"/><circle cx="12" cy="13" r="3.2"/>', pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>', ctr: '<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>', up: '<path d="M6 14.5l6-6 6 6"/>', dn: '<path d="M6 9.5l6 6 6-6"/>' };
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
export class Touch {
  constructor(app) {
    this.app = app; this.in = app.input; this.tilt = new Tilt(); this.v = [0, 0]; this.rud = 0; this.el = document.createElement('div'); this.el.id = 'pad'; this.el.hidden = true; document.body.append(this.el); document.body.classList.add('mob'); this.in.mob = this; this.build();
    const t = document.createElement('div'); t.id = 'turn'; t.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="20" width="48" height="26" rx="5"/><path d="M22 10a22 22 0 0 1 20 0M42 10l-1-6M42 10l-6 1"/></svg><b>Turn your phone sideways</b><p>If the screen does not rotate, turn off the rotation lock in Control Center.</p>'; document.body.append(t);
    for (const e of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(e, (x) => x.preventDefault(), { passive: false });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (app.state === 'fly' && !app.dmg?.seq) app.event('pause'); } else this.wake(); });
  }
  get mode() { return this.app.set.steer === 'stick' ? 'stick' : 'tilt'; }
  get portrait() { return innerHeight > innerWidth; }
  build() {
    const jet = plane.jet; this.el.innerHTML = `<div class="tl"><button data-t="pause" aria-label="Pause">${ic('pause')}</button><button data-t="center" class="c" aria-label="Center tilt">${ic('ctr')}<span>Center</span></button></div>
<div class="thr" role="slider" aria-label="Throttle"><i></i><b></b><span></span></div>
<div class="lb"><button data-h="ControlLeft" class="rev"${plane.fj ? ' style="display:none"' : ''}>Reverse</button><button data-t="park" class="pk">Park</button><button data-h="KeyB" class="br">Brake</button></div>
<div class="rud" role="slider" aria-label="Rudder"><b></b><span>Rudder</span></div>
<div class="rc"><button data-t="camera" aria-label="Change camera">${ic('cam')}<span>View</span></button>${jet ? '<button data-t="gear" class="gr">Gear</button><button data-t="spoiler" class="sp">Speed brake</button>' : ''}<div class="fl"${plane.fj ? ' style="display:none"' : ''}><button data-t="fu" aria-label="Flaps up">${ic('up')}</button><span><small>Flaps</small><em></em></span><button data-t="fd" aria-label="Flaps down">${ic('dn')}</button></div><div class="tr"${plane.fj ? ' style="display:none"' : ''}><button data-h="KeyT" aria-label="Trim nose down">−</button><span>Trim</span><button data-h="KeyG" aria-label="Trim nose up">+</button></div></div>
<div class="stk" aria-label="Control stick"><b></b></div>`;
    const $ = (s) => this.el.querySelector(s); this.e = { thr: $('.thr'), tb: $('.thr b'), ti: $('.thr i'), tt: $('.thr span'), rud: $('.rud'), rb: $('.rud b'), fl: $('.fl em'), pk: $('.pk'), br: $('.br'), rev: $('.rev'), gr: $('.gr'), sp: $('.sp'), stk: $('.stk'), sb: $('.stk b') };
    const cap = (el, mv, end) => { el.onpointerdown = (x) => { x.preventDefault(); el.setPointerCapture(x.pointerId); el.dataset.p = x.pointerId; el.classList.add('on'); mv(x); }; el.onpointermove = (x) => { if (el.dataset.p === String(x.pointerId)) mv(x); }; el.onpointerup = el.onpointercancel = (x) => { if (el.dataset.p !== String(x.pointerId)) return; delete el.dataset.p; el.classList.remove('on'); end?.(); }; };
    cap(this.e.thr, (x) => { const r = this.e.thr.getBoundingClientRect(), v = clamp(1 - (x.clientY - r.top - 22) / (r.height - 44), 0, 1); this.in.c.throttle = v < .03 ? 0 : v > .97 ? 1 : v; });
    cap(this.e.rud, (x) => { const r = this.e.rud.getBoundingClientRect(); this.rud = clamp((x.clientX - r.left - r.width / 2) / (r.width / 2 - 24), -1, 1); }, () => { this.rud = 0; });
    cap(this.e.stk, (x) => { const r = this.e.stk.getBoundingClientRect(), k = r.width / 2 - 14; let a = (x.clientX - r.left - r.width / 2) / k, b = (x.clientY - r.top - r.height / 2) / k; const l = Math.hypot(a, b); if (l > 1) { a /= l; b /= l; } this.v = [a, b]; }, () => { this.v = [0, 0]; });
    for (const b of this.el.querySelectorAll('[data-h]')) cap(b, () => this.in.k.add(b.dataset.h), () => this.in.k.delete(b.dataset.h));
    for (const b of this.el.querySelectorAll('[data-t]')) { b.onpointerdown = (x) => { x.preventDefault(); b.classList.add('on'); }; b.onpointercancel = b.onpointerleave = () => b.classList.remove('on'); b.onpointerup = () => { if (!b.classList.contains('on')) return; b.classList.remove('on'); this.tap(b.dataset.t); }; }
  }
  tap(k) { const n = this.in, a = this.app; if (k === 'pause') a.event('pause'); else if (k === 'center') { this.tilt.center(); a.ui.msg('Centered. This is now level.', 1200); } else if (k === 'camera') n.press('KeyC'); else if (k === 'park') { n.press('KeyP'); if (!n.c.parking && this.tilt.live) this.tilt.center(); } else if (k === 'gear') n.press('KeyL'); else if (k === 'spoiler') n.press('KeyX'); else if (k === 'fu') n.press('KeyV'); else if (k === 'fd') n.press('KeyF'); }
  // Uçuş kumandası: null ise dokunmatik yönlendirme yok (kol bağlı ya da izin bekleniyor)
  stick() { const s = this.app.set; if (this.mode === 'stick') return this.v.map((v) => v * (.45 + .55 * v * v)); return this.tilt.live ? this.tilt.stick(s.tsens, s.tinv === 'on') : [0, 0]; }
  begin() { this.build(); this.wake(); this.box?.remove(); this.box = null; this.check(900, true); }
  // Eğim verisi geliyorsa başla, gelmiyorsa izin kutusunu göster
  check(ms, set) { clearTimeout(this.bt); if (this.mode === 'tilt') this.bt = setTimeout(() => { if (this.app.state !== 'fly' || this.mode !== 'tilt' || this.in.padSeen || this.box) return; if (!this.tilt.live) this.prompt(); else if (set) this.tilt.center(); }, ms); }
  get wait() { return !!this.box || this.portrait; }
  prompt() {
    const a = this.app, d = this.box = document.createElement('div'); d.className = 'sheet tq'; const draw = (bad) => { d.innerHTML = `<section class="card s"><h2>${bad ? 'Tilt control is not available' : 'Fly by tilting your phone'}</h2><p>${bad ? (IOS ? 'Motion access was not allowed. Close the game completely, open it again and choose Allow, or use the touch stick.' : 'This device did not send motion data. Use the touch stick instead.') : 'Hold the phone sideways in a comfortable position. That position becomes level.'}</p><div class="row"><button class="btn${bad ? ' go' : ''}" data-x="stick">Use touch stick</button><button class="btn${bad ? '' : ' go'}" data-x="tilt">${bad ? 'Try again' : 'Start tilt control'}</button></div></section>`; }; draw(this.tilt.denied);
    d.onclick = async (e) => { const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return; if (x === 'stick') { a.set.steer = 'stick'; a.save(); return this.done(); } const ok = await this.tilt.ask(); await new Promise((r) => setTimeout(r, 450)); if (ok && this.tilt.live) { this.tilt.center(); this.done(); a.ui.msg('Tilt to fly. Tap Center to reset level.', 2600); } else draw(true); }; document.querySelector('#ui').append(d); this.sync();
  }
  done() { this.box?.remove(); this.box = null; this.app.last = performance.now(); this.sync(); }
  sync() { const a = this.app, on = a.state === 'fly' && !a.dmg?.seq && !this.in.padSeen && !this.box; if (on !== !this.el.hidden) { this.el.hidden = !on; if (!on) { this.v = [0, 0]; this.rud = 0; for (const b of this.el.querySelectorAll('[data-h]')) this.in.k.delete(b.dataset.h); } } document.body.classList.toggle('fly', a.state === 'fly'); document.body.classList.toggle('stick', this.mode === 'stick'); return on; }
  update(S, c) {
    if (!this.sync()) return; const e = this.e, T = (n, v) => { if (n.textContent !== v) n.textContent = v; }, C = (n, k, v) => n && n.classList.toggle(k, !!v); const th = Math.round(c.throttle * 100); if (th !== this.th) { this.th = th; e.tb.style.bottom = `calc((100% - 44px) * ${c.throttle})`; e.ti.style.transform = `scaleY(${c.throttle})`; T(e.tt, thrText(c.throttle)); }
    const r = Math.round((this.rud || c.rudder) * 50) / 50; if (r !== this.rr) { this.rr = r; e.rb.style.left = `calc(50% + (50% - 24px) * ${r})`; } T(e.fl, (plane.flapT?.[plane.flaps.findIndex((f) => Math.abs(f - c.flaps) < .02)] || Math.round(c.flaps * 30) + '°').replace(/flaps /i, '')); C(e.pk, 'lit', c.parking); C(e.gr, 'lit', S.gear > .98); C(e.gr, 'mv', S.gear > .02 && S.gear < .98); C(e.sp, 'lit', c.spoiler || c.autoSp); e.rev.hidden = !(plane.jet && S.ground && c.throttle < .02 && S.gs > 8); e.pk.hidden = e.br.hidden = !(S.ground || S.agl < 600); if (this.mode === 'stick') e.sb.style.transform = `translate(${(this.v[0] * 42).toFixed(0)}px,${(this.v[1] * 42).toFixed(0)}px)`;
  }
  async wake() { try { if (!this.wl || this.wl.released) this.wl = await navigator.wakeLock?.request('screen'); } catch { /* izin yok */ } }
}
