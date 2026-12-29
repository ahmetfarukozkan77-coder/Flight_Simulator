// Görevler: oyun/data/missions.json okunur. Yeni görev eklemek için yalnızca o dosya değişir.
// Görev sürerken uçak, hava, saat ve rota geçicidir; oyuncunun kendi ayarları "keep" içinde bekler ve bitince geri gelir.
import { PLANES, plane } from './planes.js';
import { PRESETS } from './weather.js';
import { AIRPORTS, apPos, runways } from './airport.js';
import { IS_PIT, REGION, byId, distLL } from './region.js';
import { Ambulance } from './scene.js';
import { FT, R2D, clamp, llToWorld, wrap180 } from './geo.js';
const NM = 1852, KEY = 'ucnehir.missions', GO = 'ucnehir.ms';
const TIME = { now: 'now', sunrise: 'dogus', noon: 'ogle', sunset: 'batis', night: 'gece' }, SEASON = { auto: 'auto', summer: 'yaz', fall: 'sonbahar', winter: 'kis' };
const GRADES = [[95, 'S'], [85, 'A'], [70, 'B'], [50, 'C'], [0, 'D']];
export const grade = (p) => GRADES.find(([m]) => p >= m)[1];
const list = (x) => [].concat(x ?? []), n0 = (x) => Math.round(x).toLocaleString('en-US'), clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const preset = (w) => typeof w === 'string' ? PRESETS[w] : w && typeof w === 'object' ? { ...PRESETS.acik, name: 'Mission weather', ...w } : null;

// --- adım türleri: done(görev, adım, S, c, dt) doğru dönünce sıradaki adıma geçilir
const STEPS = {
  takeoff: { ok: () => true, done: (M, s, S) => M.agl > (s.agl ?? 50) && !S.ground },
  climb: { ok: (s) => isFinite(s.alt), done: (M, s, S) => S.msl >= s.alt - 100 },
  flyTo: { ok: (s) => (isFinite(s.lat) && isFinite(s.lon)) || byId.has(s.ap), done: (M, s, S) => M.dist(s) < (s.radius ?? 900) && S.msl >= (s.altMin ?? -1e9) && S.msl <= (s.altMax ?? 1e9) },
  land: { ok: (s, m) => list(s.at ?? m.dest).length > 0, done: () => false },                       // onTouch ilerletir
  stop: { ok: () => true, done: (M, s, S) => !!M.td && S.ground && S.gs < 4 },
  event: { ok: (s, m) => list(m.events).some((e) => e.type === s.event), done: (M, s) => M.fired[s.event] !== undefined },
  speed: { ok: (s) => isFinite(s.min) && isFinite(s.max), done: (M, s, S, c, dt) => (M.held = S.kias >= s.min && S.kias <= s.max ? M.held + dt : 0) > (s.hold ?? 3) },
  heading: { ok: (s) => byId.has(s.to), done: (M, s, S) => Math.abs(M.turn(s, S)) < (s.within ?? 12) },
};
// --- olay türleri
const EVENTS = {
  message: { ok: (e) => !!e.text, run: () => {} },
  // Hasar kaydı açmadan motoru durdurur; yeniden doğunca input.dead ve manyetolar kendiliğinden sıfırlanır
  engineFail: { ok: () => true, run: (M) => { const i = M.app.input; i.dead = true; i.c.magnetos = 0; i.c.starter = false; if (M.app.S.running) M.app.audio.once('cut', .6); } },
  weatherChange: { ok: (e) => !!preset(e.weather), run: (M, e) => { const a = M.app; M.wx = a.wx = preset(e.weather); a.world.setWeather(a.wx, a.world.date, a.opt.season); a.fdm.applyWeather(a.wx); } },
};
// --- puan türleri: ratio 0-1, text sonuç ekranındaki açıklama; step (varsa) her fizik adımında çağrılır
const SCORES = {
  time: { name: 'Time', ok: (q) => q.zero > q.full, ratio: (M, q) => clamp((q.zero * 60 - M.clock) / ((q.zero - q.full) * 60), 0, 1), text: (M) => clock(M.clock) + ' min' },
  landing: { name: 'Landing', ok: () => true, ratio: (M) => M.td ? M.app.score(M.td) / 100 : 0, text: (M) => M.td ? `${n0(-M.td.f)} ft/min · ${Math.abs(M.td.sd).toFixed(0)} m off centerline` : '' },
  route: { name: 'Gates', ok: (q, m) => typeof m.dest === 'string', ratio: (M) => M.gates ? clamp(M.hits / (M.gates * .9), 0, 1) : 0, text: (M) => `${M.hits} of ${M.gates}` },
  altitude: { name: 'Altitude', ok: (q) => isFinite(q.alt), init: (st) => { st.in = 0; st.n = 0; }, step: (M, q, st, dt, S) => { const d = Math.abs(S.msl - q.alt); if (d < 100) st.on = true; if (st.on && !M.near) { st.n += dt; if (d <= (q.tol ?? 200)) st.in += dt; } }, ratio: (M, q, st) => st.n ? st.in / st.n : 0, text: (M, q, st) => `${Math.round(st.n ? st.in / st.n * 100 : 0)}% of cruise within ${q.tol ?? 200} ft` },
  // Hız aralığında geçen süre. Olaydan sonra başlarsa ilk oturma için 20 saniye tanınır; palye (150 ft altı) sayılmaz
  speed: { name: 'Speed', ok: (q) => q.max > q.min, init: (st) => { st.in = 0; st.n = 0; st.g = 0; st.on = false; }, step: (M, q, st, dt, S) => { if (S.ground || M.agl < 150 || (q.since && M.fired[q.since] === undefined)) return; const k = S.kias >= q.min && S.kias <= q.max; if (!st.on) { st.g += dt; st.on = k || st.g > 20; if (!st.on) return; } st.n += dt; if (k) st.in += dt; }, ratio: (M, q, st) => st.n ? st.in / st.n : 0, text: (M, q, st) => `${Math.round(st.n ? st.in / st.n * 100 : 0)}% of the time` },
  onRunway: { name: 'On the runway', ok: () => true, ratio: (M) => M.app.S.paved && M.rwAt(M.app.S.pos, 0) ? 1 : 0, text: (M) => M.app.S.paved ? 'Yes' : 'No' },
  // Yolcu konforu: yumuşatılmış G, yatış ve alçalma. Türbülansın yaptığı küçük G oynamaları toplamda en çok %30 götürür
  comfort: { name: 'Comfort', ok: () => true, init: (st) => { st.v = 1; st.gz = 1; st.air = 0; }, step: (M, q, st, dt, S) => {
    st.gz += (S.nz - st.gz) * (1 - Math.exp(-dt / .5)); if (S.ground || M.agl < 20) { if (S.ground) st.gz = 1; return; } if ((M.app.air || 0) < 2) return; const lo = q.gMin ?? .8, hi = q.gMax ?? 1.25, o = Math.max(st.gz - hi, lo - st.gz, 0);
    if (o > .25) st.v -= dt * .035; else if (o > 0) { const d = Math.min(dt * .02, .3 - st.air); if (d > 0) { st.air += d; st.v -= d; } } const b = Math.abs(S.phi) * R2D - (q.bank ?? 30); if (b > 0) st.v -= dt * (.015 + Math.min(.03, b * .0015)); const k = -S.fpm - (q.sink ?? 1000); if (k > 0) st.v -= dt * (.02 + Math.min(.03, k * .00004)); st.v = clamp(st.v, 0, 1); },
  ratio: (M, q, st) => st.v, text: (M, q, st) => Math.round(st.v * 100) + '%' },
};
// --- başarısızlık türleri: touch teker değince, stop durunca bakılır; metin dönerse görev biter
const FAILS = {
  crash: {},                                                                                          // kaza her görevde görevi bitirir
  offAirport: { touch: (M) => M.atDest(M.app.S.pos, 60) ? null : 'You touched the ground outside the airport.', stop: (M) => M.atDest(M.app.S.pos, 60) ? null : 'You stopped outside the airport.' },
  wrongAirport: { stop: (M) => M.atDest(M.app.S.pos, 400) ? null : `You stopped somewhere other than ${list(M.m.dest).join(' or ')}.` },
  hardLanding: { touch: (M, f, t) => -t.f > (f.fpm ?? 600) ? `The landing was too hard: ${n0(-t.f)} ft/min. The limit is ${n0(f.fpm ?? 600)}.` : null },
};
const typed = (x) => typeof x === 'string' ? { type: x } : x || {};

// Görevi denetler; sorun varsa açıklamasını döndürür. Sorunlu görev listede görünmez, oyun çökmez
export function check(m) {
  if (!m || typeof m !== 'object') return 'not an object'; if (!m.id || !m.title) return 'id or title is missing'; if (!Object.hasOwn(PLANES, m.plane)) return `unknown plane "${m.plane}"`;
  if (!preset(m.weather)) return `unknown weather "${m.weather}"`; if (!Object.hasOwn(TIME, m.time ?? 'noon')) return `unknown time "${m.time}"`; if (!Object.hasOwn(SEASON, m.season ?? 'auto')) return `unknown season "${m.season}"`;
  if (m.region !== 'pittsburgh' && !(isFinite(m.region?.lat) && isFinite(m.region?.lon))) return 'region is missing';
  const s = m.start || {}; if (!(s.ap || s.runway ? byId.has(String(s.ap || s.runway).split(' ')[0]) : [s.lat, s.lon, s.hdg, s.agl].every(isFinite))) return 'start is not valid'; const D = list(m.dest); if (!D.length || D.some((k) => !byId.has(String(k).split(' ')[0]))) return 'dest is not valid';
  if (!Array.isArray(m.steps) || !m.steps.length) return 'steps is empty'; if (!Array.isArray(m.scoring) || !m.scoring.length) return 'scoring is empty';
  for (const [name, T, L] of [['step', STEPS, m.steps], ['event', EVENTS, list(m.events)], ['scoring', SCORES, m.scoring], ['fail', FAILS, list(m.fail).map(typed)]]) for (const x of L) { if (!x || !Object.hasOwn(T, x.type)) return `unknown ${name} type "${x?.type}"`; if (T[x.type].ok && !T[x.type].ok(x, m)) return `${name} "${x.type}" is not complete`; }
  if (m.scoring.some((q) => !(q.points > 0))) return 'scoring points must be above zero'; for (const e of list(m.events)) { const a = list(e.after ?? 0); if (!a.every(isFinite)) return `event "${e.type}" has a bad time`; } return null;
}
export class Missions {
  constructor(app) { this.app = app; this.all = []; this.m = null; this.keep = null; this.cur = null; this.ready = null; }
  get on() { return !!this.m; }
  load() { return this.ready ||= (async () => { try { const r = await fetch('./data/missions.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(), seen = new Set(); if (!Array.isArray(j?.missions)) throw new Error('"missions" list is missing'); this.all = j.missions.filter((m) => { let e; try { e = check(m) || (seen.has(m.id) ? 'id is used twice' : null); } catch (x) { e = x.message; } if (e) console.warn(`Mission "${m?.id ?? '?'}" is hidden: ${e}`); else seen.add(m.id); return !e; }); } catch (e) { console.warn('Could not load missions:', e.message); this.all = []; } return this.all; })(); }
  best(id) { const b = read(KEY)?.[id]; return b && isFinite(b.score) ? b : null; }
  keepBest(id, score, time) { const o = read(KEY), all = o && typeof o === 'object' ? o : {}, b = all[id]; if (b && b.score >= score) return false; all[id] = { score, grade: grade(score), time: Math.round(time) }; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* depolama kapalı */ } return !!b; }
  weather() { return this.wx; }
  name(m) { return { plane: PLANES[m.plane].name, from: m.start.name || (m.start.ap || m.start.runway ? this.apName(m.start.ap || m.start.runway) : 'In the air'), to: m.destName || list(m.dest).map((k) => this.apName(k)).join(' or '), wx: preset(m.weather) }; }
  apName(k) { const a = byId.get(k.split(' ')[0]); return `${a?.name || AIRPORTS[k]?.[0] || ''} (${k})`.trim(); }
  loaded(m) { return m.region === 'pittsburgh' ? IS_PIT : distLL(REGION.lat, REGION.lon, m.region.lat, m.region.lon) < 20000; }
  // --- başlat ve bırak
  async start(id) {
    const a = this.app, m = this.all.find((x) => x.id === id); if (!m || this.busy) return; if (!this.loaded(m)) { let old = null; try { old = localStorage.getItem('ucnehir.region'); sessionStorage.setItem(GO, JSON.stringify({ id, region: old, opt: this.keep?.opt || a.opt })); } catch { a.ui.msg('Browser storage is off, could not change region', 3000); return; } return a.goRegion(null, m.region === 'pittsburgh' ? null : m.region, true); }
    this.busy = true; this.keep ||= { opt: structuredClone(a.opt), plane: a.set.plane, gates: a.set.gates }; this.m = m; this.wx = preset(m.weather); a.ui.msg('Preparing mission', 1500);
    try {
      const s = m.start, D = m.dest; await a.pickPlane(m.plane, true); if (plane.id !== m.plane) throw new Error('the aircraft did not load');
      a.set.gates = 'on'; a.opt = { ...a.opt, mode: 'route', wx: typeof m.weather === 'string' ? m.weather : 'acik', time: TIME[m.time ?? 'noon'], season: SEASON[m.season ?? 'auto'], plan: { dep: s.ap || s.runway || null, pt: s.ap || s.runway ? null : { lat: s.lat, lon: s.lon, hdg: s.hdg, agl: s.agl }, arr: typeof D === 'string' ? D : null, alt: m.cruise ?? 3500 } };
      await a.startPlan();
    } catch (e) { console.warn(e); this.quit(); a.toMenu(true); a.ui.msg('Could not start the mission: ' + e.message, 4000); } finally { this.busy = false; }
  }
  // Bölge değişip sayfa yenilendiyse görevi sürdür; oyuncunun eski bölgesi ve planı hemen geri yazılır
  async resume() {
    let g = null; try { g = JSON.parse(sessionStorage.getItem(GO)); sessionStorage.removeItem(GO); } catch { /* boş */ } if (!g?.id) return false; const a = this.app; try { if (g.region === null) localStorage.removeItem('ucnehir.region'); else localStorage.setItem('ucnehir.region', g.region); } catch { /* boş */ }
    this.keep = { opt: g.opt || structuredClone(a.opt), plane: a.set.plane, gates: a.set.gates }; await this.load(); if (!this.all.some((m) => m.id === g.id)) { this.quit(); return false; } await this.start(g.id); return true;
  }
  quit() {
    const a = this.app, k = this.keep; this.m = null; this.keep = null; this.scene?.dispose(); this.scene = null; a.ui.comfort(null); if (!k) return; a.opt = k.opt; a.set.gates = k.gates; a.target = null; a.follow = null; a.route = null; a.set.plane = k.plane; a.save(); if (plane.id !== k.plane) a.pickPlane(k.plane, true);
  }
  // --- her kalkışta ve yeniden başlatmada (App.fly sonunda) çağrılır
  begin() {
    const m = this.m; if (!m) return; this.i = 0; this.held = 0; this.t = 0; this.clock = 0; this.rolling = !m.start.ap && !m.start.runway; this.td = null; this.tdSeen = null; this.fired = {}; this.over = false; this.gt = 1; this.agl = 0; this.near = false; this.hits = 0; this.gates = this.app.follow?.rt.gates.length || 0; this.scene?.dispose(); this.scene = null; this.scT = 0;
    this.ev = list(m.events).map((e) => { const a = list(e.after ?? 0); return { e, at: a.length > 1 ? a[0] + Math.random() * (a[1] - a[0]) : a[0], done: false }; }); this.st = m.scoring.map((q) => { const s = {}; SCORES[q.type].init?.(s); return s; }); this.fl = [...list(m.fail)].map(typed); this.cf = m.scoring.findIndex((q) => q.type === 'comfort'); this.app.ui.comfort(this.cf >= 0 ? 1 : null, m.scoring[this.cf]?.label); this.app.ui.lastGoal = null;
    this.to = apPos(list(m.dest)[0].split(' ')[0]); this.app.target = null;
  }
  // Varış havaalanının sınırı içinde mi? pay: pistten dışarı bırakılan metre
  rwAt(p, pad) { for (const k of list(this.m.dest)) for (const r of runways) { if (r.ap !== k.split(' ')[0]) continue; const x = p.x - r.thr.x, z = p.z - r.thr.z, al = x * r.dir.x + z * r.dir.z, sd = Math.abs(x * r.right.x + z * r.right.z); if (al > -pad && al < r.len + pad && sd < r.W / 2 + pad) return r; } return null; }
  atDest(p, pad) { return !!this.rwAt(p, Math.max(pad, 120)); }
  pos(s) { const k = s.ap || s.to || s.at; return s.p_ ||= k ? apPos(String(list(k)[0]).split(' ')[0]) : llToWorld(s.lat, s.lon, 0); }
  dist(s) { const p = this.pos(s), q = this.app.S.pos; return Math.hypot(p.x - q.x, p.z - q.z); }
  // En yakın piste (ucuna ya da kenarına) uzaklık, m
  strip(p) { let b = 1e9; for (const k of list(this.m.dest)) for (const r of runways) { if (r.ap !== k.split(' ')[0]) continue; const x = p.x - r.thr.x, z = p.z - r.thr.z, al = x * r.dir.x + z * r.dir.z, e = al - clamp(al, 0, r.len), sd = x * r.right.x + z * r.right.z; b = Math.min(b, Math.hypot(e, sd)); } return b; }
  turn(s, S) { const p = this.pos(s); return wrap180(Math.atan2(p.x - S.pos.x, -(p.z - S.pos.z)) * R2D - S.psi * R2D); }
  // Adım yazısındaki {turn}, {dist}, {glide} yerlerini doldurur
  say(s, S) {
    const F = this.app.follow; if (s.guide && F) return F.text(S); let t = s.text || s.goal || ''; if (!t.includes('{')) return t; const q = s.to || s.at || s.ap || isFinite(s.lat) ? s : { at: this.m.dest, p_: this.to }, d = this.dist(q), b = this.turn(q, S), room = this.agl * FT * (this.m.glideRatio || 9) - this.strip(S.pos);
    return t.replace('{turn}', Math.abs(b) < 8 ? 'straight ahead' : `<b>${Math.round(Math.abs(b))}° ${b > 0 ? 'right' : 'left'}</b>`).replace('{dist}', `${(d / NM).toFixed(1)} NM`)
      .replace('{glide}', this.agl < 300 ? '' : room > 1500 ? 'You have height to spare.' : room > 0 ? 'You can just make it.' : 'You are low, do not waste any height.');
  }
  next() { this.i++; this.held = 0; this.gt = 1; this.app.audio.once('click', .5); }
  // Her fizik adımından sonra (App.lesson yerine)
  step(dt, S, c) {
    const a = this.app, m = this.m; if (this.over) return; this.t += dt; this.agl = S.agl - plane.sit; if (!this.rolling && S.gs > 3) this.rolling = true; if (this.rolling) this.clock += dt;
    for (const x of this.ev) if (!x.done && this.t >= x.at) { x.done = true; this.fired[x.e.type] = this.t; EVENTS[x.e.type].run(this, x.e); if (x.e.text) { if (x.e.type === 'message') a.ui.msg(x.e.text, 5000); else a.ui.alert(x.e.text, 1, 6000); } }
    const F = a.follow; if (F) { const r = F.step(S); if (r.pass) a.audio.once('click', .5); this.hits = F.hit; this.near = F.i >= this.gates - 4; }
    for (let k = 0; k < m.scoring.length; k++) SCORES[m.scoring[k].type].step?.(this, m.scoring[k], this.st[k], dt, S);
    if (a.td && a.td !== this.tdSeen) { this.tdSeen = this.td = a.td; for (const f of this.fl) { const w = FAILS[f.type].touch?.(this, f, this.td); if (w) return this.fail(w); } const j = m.steps.findIndex((s, k) => k >= this.i && s.type === 'land'); if (j >= 0 && this.landOk(m.steps[j], this.td)) { this.i = j; this.next(); } }
    if (this.td && !S.ground && this.agl > 60) { this.td = null; const j = m.steps.findIndex((s) => s.type === 'land'); if (j >= 0 && this.i > j) { this.i = j; this.gt = 1; } }                                        // pas geçti: yeniden inmesi gerekir
    if (this.td && S.ground && S.gs < 4) { for (const f of this.fl) { const w = FAILS[f.type].stop?.(this, f); if (w) return this.fail(w); } }
    const s = m.steps[this.i]; if (s && STEPS[s.type].done(this, s, S, c, dt)) this.next(); if (this.i >= m.steps.length) return this.win(S);
    if ((this.gt += dt) > .2) { this.gt = 0; const q = m.steps[this.i]; a.ui.goal(`<i>${this.i + 1}/${m.steps.length}</i>${this.say(q, S)}`); a.target = this.fired.engineFail !== undefined || typeof m.dest === 'string' ? a.tgt(list(m.dest)[0].split(' ')[0]) : null; if (this.cf >= 0) a.ui.comfort(this.st[this.cf].v); if (m.scene) this.stage(S); }
  }
  landOk(s, t) { const L = list(s.at ?? this.m.dest); return L.some((k) => k === t.rw.id || k === t.rw.ap) && this.atDest(this.app.S.pos, 60); }
  // Yalnızca Ultra: varışa yaklaşınca apron sahnesi kurulur
  stage(S) { const a = this.app, q = this.m.scene; if (this.scene || a.set.quality !== 'ultra' || q.type !== 'ambulance' || this.scT === -1) { this.scene?.settle(a.world, this.app.S.pos); return; } const p = this.scP ||= llToWorld(q.lat, q.lon, 0); if (Math.hypot(p.x - S.pos.x, p.z - S.pos.z) > (q.within ?? 3000)) return; this.scT = -1; try { this.scene = new Ambulance(a.world, q); } catch (e) { console.warn('Scene:', e.message); } }
  frame(dt) { this.scene?.update(dt); }
  // --- sonuç
  end() { this.over = true; const a = this.app; a.over = true; a.state = 'pause'; a.input.enabled = false; a.td = null; a.ui.goal(''); a.ui.comfort(null); a.ui.msg('', 1); }
  fail(why, title = 'Mission failed', stats = []) { if (this.over && this.app.over) return; const step = this.m.steps[Math.min(this.i, this.m.steps.length - 1)]; this.end(); this.app.ui.missionResult({ m: this.m, failed: true, title, text: why, stats: [...stats, ['Reached', `Step ${Math.min(this.i + 1, this.m.steps.length)} of ${this.m.steps.length}`], ['Flight time', clock(this.t)]], step: step.goal, best: this.best(this.m.id) }); }
  win() {
    const m = this.m, sum = m.scoring.reduce((t, q) => t + q.points, 0), rows = m.scoring.map((q, k) => { const T = SCORES[q.type], r = clamp(T.ratio(this, q, this.st[k]) || 0, 0, 1); return { name: q.label || T.name, got: q.points * r, max: q.points, text: T.text(this, q, this.st[k]) }; }), score = Math.round(rows.reduce((t, r) => t + r.got, 0) / sum * 100), old = this.best(m.id), rec = this.keepBest(m.id, score, this.t);
    this.end(); this.app.ui.missionResult({ m, score, grade: grade(score), rows, record: rec, first: !old, best: this.best(m.id), time: clock(this.t) });
  }
}
export { TIME, SEASON };
