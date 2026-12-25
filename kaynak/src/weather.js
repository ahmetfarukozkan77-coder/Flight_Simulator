import { clamp, D2R, lerp, wrap180 } from './geo.js';
import { METARS, byId } from './region.js';
import { LOCAL } from './terrain.js';
const COV = { SKC: 0, CLR: 0, CAVOK: 0, NCD: 0, NSC: 0, FEW: .18, SCT: .42, BKN: .75, OVC: 1, OVX: 1, VV: 1 };
// Hazır havalar. windDir: rüzgârın geldiği gerçek yön
export const PRESETS = {
  acik: { name: 'Clear morning', windDir: 270, wind: 4, gust: 0, visSm: 10, clouds: [], tempC: 14, dewC: 6, qnh: 30.12, precip: null, turb: 0 },
  parcali: { name: 'Partly cloudy', windDir: 250, wind: 9, gust: 14, visSm: 10, clouds: [{ c: 'SCT', ft: 4500 }, { c: 'FEW', ft: 25000 }], tempC: 22, dewC: 12, qnh: 30.02, precip: null, turb: 1 },
  sis: { name: 'Foggy valley', windDir: 0, wind: 0, gust: 0, visSm: 2, clouds: [{ c: 'FEW', ft: 1200 }], tempC: 9, dewC: 9, qnh: 30.2, precip: null, turb: 0 },
  yagmur: { name: 'Rain, low ceiling', windDir: 240, wind: 13, gust: 20, visSm: 4, clouds: [{ c: 'OVC', ft: 2200 }], tempC: 11, dewC: 10, qnh: 29.62, precip: 'rain', turb: 2 },
  kar: { name: 'Snowfall', windDir: 290, wind: 10, gust: 16, visSm: 2.5, clouds: [{ c: 'OVC', ft: 2600 }], tempC: -4, dewC: -6, qnh: 29.8, precip: 'snow', turb: 1 },
  yan: { name: 'Crosswind', windDir: 190, wind: 14, gust: 20, visSm: 10, clouds: [{ c: 'FEW', ft: 5000 }], tempC: 18, dewC: 7, qnh: 29.95, precip: null, turb: 2 },
};
export function parseMetar(m) {
  // aviationweather.gov JSON kaydı -> oyun havası. Eksik alanlar güvenli değere düşer.
  const raw = String(m.rawOb || '').replace(/[<>&"]/g, ''); const w = { name: 'Live weather', live: true, raw, station: m.icaoId };
  const g = raw.match(/\b(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT\b/);
  w.vrb = g?.[1] === 'VRB' || m.wdir === 'VRB'; w.windDir = g && !w.vrb ? +g[1] : (typeof m.wdir === 'number' ? m.wdir : 0);
  w.wind = g ? +g[2] : (+m.wspd || 0); w.gust = g?.[3] ? +g[3] : (+m.wgst || 0);
  let v = 10; const vs = raw.match(/\b(M|P)?(?:(\d{1,2}) )?(\d{1,2})(?:\/(\d{1,2}))?SM\b/);
  if (vs) v = vs[4] ? (+(vs[2] || 0)) + vs[3] / vs[4] : +vs[3]; else if (m.visib != null) v = parseFloat(m.visib) || 10; w.visSm = clamp(v, .1, 10);
  const cl = [...raw.split(/\bRMK\b/)[0].matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3})/g)].map((c) => ({ c: c[1], ft: +c[2] * 100 }));
  w.clouds = cl.length ? cl : (m.clouds || []).filter((c) => c.base != null).map((c) => ({ c: c.cover, ft: c.base }));
  w.tempC = m.temp ?? 12; w.dewC = m.dewp ?? w.tempC - 6; const a = raw.match(/\bA(\d{4})\b/); w.qnh = a ? a[1] / 100 : (m.altim ? m.altim / 33.8639 : 29.92);
  const body = raw.split(/\bRMK\b/)[0]; w.precip = /(^|\s)[-+]?(SH|BL|DR)?(SN|SG|GS|PL)\w*/.test(body) ? 'snow' : /(^|\s)[-+]?(TS|SH|FZ)?(RA|DZ)\w*/.test(body) ? 'rain' : null; w.heavy = /\s\+/.test(body);
  w.turb = w.gust > 34 || w.wind > 28 ? 3 : w.gust > 22 || w.wind > 20 ? 2 : (w.gust || w.wind > 12) ? 1 : 0; w.elevFt = byId.get(w.station)?.main[4]; w.time = m.reportTime || (m.obsTime ? new Date(m.obsTime * 1000).toISOString() : null);
  return w;
}
// Web adresinden açılınca kendi sunucumuz yoktur. ABD istasyonları NWS'ten okunur, başka ülkede hazır hava kullanılır.
// Ham rapor boş gelirse ölçülen değerlerden METAR biçiminde yazılır
function synth(k, p) {
  const q = (x) => (typeof x?.value === 'number' ? x.value : null), n2 = (x, n) => String(Math.round(x)).padStart(n, '0'), d = q(p.windDirection), v = q(p.windSpeed), g = q(p.windGust), vis = q(p.visibility), t = q(p.temperature), dw = q(p.dewpoint), b = q(p.barometricPressure), T = (x) => (x < 0 ? 'M' : '') + n2(Math.abs(x), 2), o = [k]; if (v === null && t === null) return '';
  const kt = Math.round((v || 0) / 1.852); o.push(`${kt && d === null ? 'VRB' : n2(kt ? d : 0, 3)}${n2(kt, 2)}${g ? 'G' + n2(g / 1.852, 2) : ''}KT`); if (vis !== null) { const m = vis / 1609.34; o.push(m >= 1 ? Math.min(10, Math.round(m)) + 'SM' : Math.max(1, Math.round(m * 4)) + '/4SM'); }
  for (const w of p.presentWeather || []) { const s = /snow|ice/.test(w.weather) ? 'SN' : /rain|drizzle|thunder/.test(w.weather) ? 'RA' : ''; if (s) { o.push((w.intensity === 'heavy' ? '+' : w.intensity === 'light' ? '-' : '') + s); break; } }
  const L = (p.cloudLayers || []).filter((c) => /^(FEW|SCT|BKN|OVC|VV)$/.test(c.amount) && q(c.base) !== null); if (L.length) for (const c of L) o.push(c.amount + n2(q(c.base) / 30.48, 3)); else o.push('CLR'); if (t !== null) o.push(`${T(t)}/${dw === null ? '' : T(dw)}`); if (b !== null) o.push('A' + n2(b / 33.8639, 4)); return o.join(' ');
}
async function nws() {
  const L = await Promise.all(METARS.filter((k) => /^[KP]/.test(k)).slice(0, 5).map(async (k) => { try { const r = await fetch(`https://api.weather.gov/stations/${k}/observations?limit=12`); if (!r.ok) return null; const F = (await r.json()).features.map((f) => f.properties), p = F.find((x) => typeof x.windSpeed?.value === 'number') || F[0]; return p ? { icaoId: k, rawOb: p.rawMessage || synth(k, p), temp: p.temperature?.value ?? undefined, dewp: p.dewpoint?.value ?? undefined, reportTime: p.timestamp } : null; } catch { return null; } })); return L.filter((x) => x?.rawOb);
}
export async function fetchLive() {
  if (!METARS.length) throw new Error('no weather station nearby'); const j = LOCAL ? await fetch('./api/metar?ids=' + METARS.join(',')).then((r) => { if (!r.ok) throw new Error('METAR ' + r.status); return r.json(); }) : await nws(), L = METARS.map((k) => j.find((x) => x.icaoId === k)).filter(Boolean); if (!L.length && j[0]) L.push(j[0]); if (!L.length) throw new Error('Empty METAR'); return L.map(parseMetar);
}
export function ceilingFt(w) { const c = w.clouds.filter((c) => /BKN|OVC|VV|OVX/.test(c.c)).map((c) => c.ft); return c.length ? Math.min(...c) : null; }
export const coverOf = (c) => COV[c] ?? .3;
export class WindModel {
  constructor() { this.t = 0; this.g = 0; this.dd = 0; }
  // Rüzgâr geldiği yönle verilir; JSBSim esilen yönü ister, bu yüzden işaret eksi.
  update(dt, w, aglFt, fdm) {
    this.t += dt; const t = this.t;
    const n = Math.sin(t * .31) * .5 + Math.sin(t * .83 + 1.3) * .3 + Math.sin(t * 1.9 + 4) * .2, gust = (w.gust > w.wind ? (w.gust - w.wind) * Math.max(0, n) : w.wind * .08 * n) * (1 - .8 * smooth01((aglFt - 300) / 2200)); // hamle yer sürtünmesinden doğar, yükseldikçe söner
    const h = Math.max(aglFt, 6), prof = clamp(Math.log(h / .3) / Math.log(33 / .3), .55, 1.9); // logaritmik sınır tabakası
    const sp = (w.wind + gust) * prof * 1.68781, veer = smooth01(aglFt / 3000) * 20, dir = ((w.vrb ? t * .6 : w.windDir) + veer + (w.wind > 3 ? n * 6 : 0)) * D2R;
    const sev = this.level === 'off' ? 0 : ([0, 2, 3, 4][w.turb] ?? 0) - (this.level === 'soft' && w.turb ? 1 : 0);
    fdm.setWind(-sp * Math.cos(dir), -sp * Math.sin(dir), 0, aglFt > 8 ? sev : 0, Math.max(5, w.wind * 1.4) * 1.3);
    this.kt = sp / 1.68781; this.dir = ((dir / D2R) % 360 + 360) % 360;
  }
}
const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export function windComponents(w, hdg) { const a = wrap180(w.windDir - hdg) * D2R; return { head: w.wind * Math.cos(a), cross: w.wind * Math.sin(a) }; }
export function metarText(w) {
  if (w.raw) return w.raw.replace(/^(METAR|SPECI)\s+/, '').split(' RMK')[0];
  const p = (n, k) => String(Math.round(n)).padStart(k, '0'), t = (x) => (x < 0 ? 'M' : '') + p(Math.abs(x), 2);
  return `${p(w.windDir, 3)}${p(w.wind, 2)}${w.gust ? 'G' + p(w.gust, 2) : ''}KT ${w.visSm}SM ${w.precip === 'rain' ? 'RA ' : w.precip === 'snow' ? 'SN ' : ''}${w.clouds.map((c) => c.c + p(c.ft / 100, 3)).join(' ') || 'CLR'} ${t(w.tempC)}/${t(w.dewC)} A${p(w.qnh * 100, 4)}`;
}
