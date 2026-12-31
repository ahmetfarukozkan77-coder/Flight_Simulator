// Yüklenecek bölge. Harita ekranı bölgeyi seçer, sayfa o bölgeyle açılır.
import tzlookup from '@photostructure/tz-lookup';
import geomag from 'geomagnetism';
const PIT = { lat: 40.3544376, lon: -79.9290467, name: 'Pittsburgh', home: 'KAGC' }, D = Math.PI / 180;
export const distLL = (a, b, c, d) => { const s = Math.sin((c - a) * D / 2) ** 2 + Math.cos(a * D) * Math.cos(c * D) * Math.sin((d - b) * D / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(s))); };
let R; try { R = JSON.parse(localStorage.getItem('ucnehir.region')); } catch { /* boş */ } if (!R || !isFinite(R.lat) || !isFinite(R.lon) || (!R.long && distLL(R.lat, R.lon, PIT.lat, PIT.lon) < 45000)) R = PIT;
if (R.name === 'Seçilen bölge') R.name = 'Selected area';
export const REGION = R, IS_PIT = R === PIT, RANGE = 120000;
const msg = (t) => { const e = document.querySelector('#bootmsg'); if (e) e.textContent = t; }; msg(`Preparing ${R.name}`);
const get = async (u, k) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r[k](); };
let A = [], C = [], G = null; try { const [a, c, g] = await Promise.all([get('./data/airports.json', 'json'), get('./data/cities.json', 'json'), get('./data/geoid.bin', 'arrayBuffer')]); A = a; C = c; G = new Int16Array(g); } catch (e) { msg('Game files missing: ' + e.message); throw e; }
// Dünya havaalanları: { id, name, city, cc, type 0-2, rw: [...], lat, lon, len }
export const WORLD = A.map(([id, name, city, cc, type, icao, rw]) => { let b = rw[0], bl = 0; for (const r of rw) { const l = distLL(r[2], r[3], r[6], r[7]); if (l > bl) { bl = l; b = r; } } return { id, name, city: city || '', cc, type, icao, rw, lat: (b[2] + b[6]) / 2, lon: (b[3] + b[7]) / 2, len: bl, main: b }; });
export const byId = new Map(WORLD.map((a) => [a.id, a]));
export const CITIES = C;                                        // [ad, ülke, enlem, boylam, nüfus], büyükten küçüğe
export function geoid(lat, lon) { if (!G) return 0; const y = Math.min(359.999, Math.max(0, (90 - lat) * 2)), x = (((lon + 180) % 360 + 360) % 360) * 2, i = Math.floor(y), j = Math.floor(x), a = y - i, b = x - j, v = (p, q) => G[p * 721 + q] / 100; return (v(i, j) * (1 - b) + v(i, j + 1) * b) * (1 - a) + (v(i + 1, j) * (1 - b) + v(i + 1, j + 1) * b) * a; }
export const TZ = (() => { try { return tzlookup(R.lat, R.lon); } catch { return 'UTC'; } })();
let gm = null; export const declAt = (lat, lon) => { try { return (gm ||= geomag.model(new Date(), { allowOutOfBoundsModel: true })).point([lat, lon]).decl; } catch { return 0; } }; export const DECL = declAt(R.lat, R.lon);
const around = () => WORLD.filter((a) => Math.abs(a.lat - R.lat) < 1.2).map((a) => ({ a, d: distLL(R.lat, R.lon, a.lat, a.lon) })).filter((x) => x.d < RANGE + 4000).sort((x, y) => x.d - y.d);
export const NEAR = around();
// Dersler ve ana ekran için bölgenin merkez havaalanı
const score = (x) => Math.min(x.a.len, 2300) - x.d * .05 + x.a.type * 150;
export const HOME = IS_PIT ? 'KAGC' : byId.has(R.home) && NEAR.some((x) => x.a.id === R.home) ? R.home : [...NEAR].sort((x, y) => score(y) - score(x))[0]?.a.id || null;
const stations = (h) => WORLD.filter((a) => a.icao && a.type > 0 && Math.abs(a.lat - h.lat) < 2.4).map((a) => ({ a, d: distLL(h.lat, h.lon, a.lat, a.lon) - (a.id === HOME && a.id === h.id ? 1e6 : 0) })).sort((x, y) => x.d - y.d).slice(0, 8).filter((x) => x.d < 250000).map((x) => x.a.id);
export const METARS = IS_PIT ? ['KAGC', 'KPIT'] : (() => { return stations(byId.get(HOME) || R); })();
// USGS görüntüsü ve su verisi yalnızca ABD'yi kapsar
export const inUS = (la, lo) => (la > 24.4 && la < 49.05 && lo > -124.9 && lo < -66.9 && !(la > 45.2 && lo > -74.7 && lo < -71 ) && !(la < 32.5 && lo < -114.8) && !(la < 31.3 && lo < -106.6) && !(la < 29 && lo < -103.3) && !(la > 42.35 && la > 42.35 + (lo + 83.1) * .19 && lo > -83.1 && lo < -76.4)) || (la > 18.8 && la < 22.4 && lo > -160.4 && lo < -154.7);
export let US = inUS(R.lat, R.lon);
// Uzun uçuşta bölge uçakla birlikte ilerler
export function setRegion(r) { Object.assign(R, r); NEAR.length = 0; NEAR.push(...around()); US = inUS(R.lat, R.lon); METARS.length = 0; METARS.push(...stations(R)); }
// Karası deniz seviyesinin altında kalan havzalar: eksi yükseklik burada su değildir
const LOW = [[32.4, 37.2, -117.4, -115], [28.4, 33.2, 34.9, 36.1], [36, 49, 46, 55.5], [42, 43.6, 87.5, 90.6], [10.8, 15.3, 39.6, 42.6], [28.4, 30.7, 26, 29.6], [50.8, 53.7, 3.2, 7.3], [-29.5, -26.8, 136, 139]];
export const lowLand = (la, lo) => LOW.some((b) => la > b[0] && la < b[1] && lo > b[2] && lo < b[3]);
export const LANDMARKS = [['Golden Gate Bridge', 37.8199, -122.4783], ['Alcatraz', 37.8267, -122.423], ['Transamerica Pyramid', 37.7952, -122.4028], ['Half Dome', 37.746, -119.5332], ['Hollywood Sign', 34.1341, -118.3215], ['Griffith Observatory', 34.1184, -118.3004], ['Santa Monica Pier', 34.0083, -118.4987], ['Statue of Liberty', 40.6892, -74.0445], ['Empire State', 40.7484, -73.9857], ['Grand Canyon', 36.0544, -112.1401], ['Hoover Dam', 36.0161, -114.7377], ['Las Vegas Strip', 36.1147, -115.1728], ['Space Needle', 47.6205, -122.3493], ['Mount Rainier', 46.8523, -121.7603], ['Willis Tower', 41.8789, -87.6359], ['Niagara Falls', 43.0799, -79.0747], ['Eiffel Tower', 48.8584, 2.2945], ['Big Ben', 51.5007, -.1246], ['Bosphorus Bridge', 41.0451, 29.0344], ['Hagia Sophia', 41.0086, 28.9802], ['Galata Tower', 41.0256, 28.9741], ['Camlica Mosque', 41.0343, 29.0706], ['Uchisar Castle', 38.6297, 34.8053], ['Goreme', 38.6431, 34.8289], ['Anitkabir', 39.9251, 32.8369], ['Mount Uludag', 40.0703, 29.2217], ['Matterhorn', 45.9763, 7.6586], ['Colosseum', 41.8902, 12.4922], ['Acropolis', 37.9715, 23.7267], ['Sagrada Família', 41.4036, 2.1744], ['Mount Fuji', 35.3606, 138.7274], ['Tokyo Tower', 35.6586, 139.7454], ['Christ the Redeemer', -22.9519, -43.2105], ['Sydney Opera House', -33.8568, 151.2153], ['Burj Khalifa', 25.1972, 55.2744], ['Pyramids of Giza', 29.9792, 31.1342]];
