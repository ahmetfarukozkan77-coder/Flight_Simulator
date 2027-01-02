// Uçağa özel her şey burada: dosyalar, ölçüler, hızlar, sınırlar. Yeni uçak eklemek için bu listeye bir kayıt eklenir.
import A172 from './anims.json';
import A182 from './anims182.json';
import A738 from './anims738.json';
import A16 from './anims16.json';
const T = (L) => (h) => { for (let i = 0; i < L.length - 1; i++) if (h <= L[i + 1][0]) return L[i][1] + (L[i + 1][1] - L[i][1]) * Math.max(0, (h - L[i][0]) / (L[i + 1][0] - L[i][0])); return L[L.length - 1][1]; };
export const PLANES = {
  c172: {
    id: 'c172', name: 'Cessna 172P', short: '172', tag: 'Trainer', text: 'Calm and forgiving. The best one to learn in.', spec: [['Engine', '160 hp'], ['Top speed', '123 kt'], ['Climb rate', '700 ft/min'], ['Prop', 'Fixed pitch']],
    dir: './models/', anim: A172, fdm: 'c172p', files: null, vrp: [34, 0, 35.75], pitch: -3, z: 0, icAgl: 3.6, icTheta: 4.2, sit: 3.4, aStall: 12.7, fuel: 100, rig: .05, fi: false,
    // Yoğunluk irtifasına göre en iyi karışım (FlightGear c172p tablosundan)
    mix: T([[0, .75], [3000, .7], [6000, .5], [9000, .35], [12000, .3], [15000, .25]]),
    flaps: [0, 1 / 3, 2 / 3, 1], flapT: ['0°', '10°', '20°', '30°'], vfe: (f) => f > .4 ? 85 : 110,
    v: { rot: 55, climb: '75–80', app: 65, vne: 158, fly: 95, thr: .68, trim: .03, fin: 70, finThr: .42, finFlap: 2 / 3, finTrim: .03, toTrim: -.05, final: 75, turb: '80–95' }, rpmMax: 2700,
    eye: [.27, -.21, .285], wing: [3.2, -5.2, 1.05], glass: 'glas', blades: ['Propeller', 'Spinner'], prop: [-1.96139, .00127, -.0519], disc: [-1.83, .0013, -.052, .955, 2],
    lights: { l: [.11, -5.68, .53], r: [.11, 5.68, .53], t: [6.1, 0, .97], b: [5.5, 0, 1.08], sl: [.15, -5.7, .53], sr: [.15, 5.7, .53] },
    parts: { left: ['LeftWheel', 'LeftWheelBrake', 'LeftWheelStrut', 'fairing2'], right: ['RightWheel', 'RightWheelBrake', 'RightWheelStrut', 'fairing3'], nose: ['NoseWheel', 'Axle', 'BottomLink', 'NoseWheelStrut', 'fairing1', 'TopLink'], prop: ['Propeller', 'Spinner'], wingL: ['wing_left', 'wing_leading_edge_left', 'leftaileron', 'LeftNavLight', 'lightlanding', 'wing_0'], wingR: ['wing_right', 'wing_leading_edge_right', 'rightaileron', 'RightNavLight'], tail: ['hstab', 'elevatorleft', 'elevatorright', 'elevatortrim'] },
    pts: [[-2, 0, -.1], [-1.5, 0, -.75], [5, 0, -.35], [6, 0, .95], [.4, 0, -.85], [.4, -5.6, .45], [.4, 5.6, .45], [.4, 0, .6], [4.6, -1.7, -.42], [4.6, 1.7, -.42]],
    // hasar: teker yükseklikleri (inç), kopunca indiği yer, yedek temas noktaları, sınırlar
    gearZ: [-20.3, -15.3, -15.1], gearUp: 7, wheels: [[-1.1, 0, -1.2], [.53, -1.12, -1.2], [.53, 1.12, -1.2]], con: [[3, 226, 0, 23, .4], [6, -20, 0, 4, .42], [7, 58, -20, 3, .42], [8, 58, 20, 3, .42], [9, -36, 0, 62, .5], [10, -41, 0, 3, .4], [11, 20, 0, 62, .6], [12, 253, 0, 78, .5]],
    scr: { l: [.5, -5.6, .4], r: [.5, 5.6, .4], t: [4.9, 0, -.45], n: [-1.6, 0, -.8], b: [-.9, 0, -.85], bl: [.6, -.6, -.85], br: [.6, .6, -.85] }, lim: { g: 4.4, gBreak: 5.7, gNeg: -1.9, gNegBreak: -2.9, vne: 158, vBreak: 183 },
    snd: { rate: .000434783, max: 2700, prop: 0, hp: 150 },
  },
  c182: {
    id: 'c182', name: 'Cessna 182S', short: '182', tag: 'Powerful tourer', text: 'Heavier and faster. You set propeller RPM with its own lever.', spec: [['Engine', '230 hp'], ['Top speed', '145 kt'], ['Climb rate', '925 ft/min'], ['Prop', 'Constant speed']],
    dir: './models/c182/', anim: A182, fdm: 'c182s', files: { 'aircraft/c182s/c182s.xml': 'c182s.xml', 'engine/engIO540AB1A5.xml': 'engIO540AB1A5.xml', 'engine/prop_79in3v.xml': 'prop_79in3v.xml' }, vrp: [0, 0, 0], pitch: 0, z: -.03, icAgl: 4.1, icTheta: 5.6, sit: 3.97, aStall: 12.7, fuel: 200, rig: .02, fi: true, cs: true, spin: true,
    mix: T([[0, 1], [3000, .97], [6000, .87], [9000, .78], [12000, .7], [15000, .62], [18000, .55]]),
    flaps: [0, .26315, .526315, 1], flapT: ['0°', '10°', '20°', 'Full'], vfe: (f) => f > .6 ? 100 : f > .3 ? 120 : 140,
    v: { rot: 55, climb: '80–85', app: 65, vne: 175, fly: 115, thr: .68, trim: .11, fin: 75, finThr: .4, finFlap: .526315, finTrim: -.05, toTrim: 0, final: 80, turb: '90–110' }, rpmMax: 2400,
    eye: [1.13, -.25, .56], aiC: [.3555, -.253, .412], cmC: [.442, 0, .685], wing: [3.9, -4.9, 1.45], glass: 'Windscreen', blades: ['Blade1', 'Blade2', 'Blade3', 'Blade1.001', 'Blade2.001', 'Blade3.001', 'Spinner'], prop: [-1.462241, .001089, .011581], disc: [-1.28, .001, .0116, 1.003, 3],
    lights: { l: [.854, -5.47, .897], r: [.854, 5.47, .897], t: [6.17, 0, .474], b: [6.165, 0, 2.08], sl: [.9, -5.48, .892], sr: [.9, 5.48, .892] },
    parts: { left: ['MainWheel.L', 'MainStrut.L', 'WheelFairing.L'], right: ['MainWheel.R', 'MainStrut.R', 'WheelFairing.R'], nose: ['FrontWheel', 'WheelFairingNose', 'NoseWheelFork', 'Damp', 'TrenDEL_01_TrenDEL_01', 'TrenDEL_04_TrenDEL_04', 'TrenDEL_05_TrenDEL_05'], prop: ['Blade1', 'Blade2', 'Blade3', 'Blade1.001', 'Blade2.001', 'Blade3.001', 'Spinner'], wingL: ['Wing.L', 'Aileron.L', 'Flap.L', 'NavLight.L'], wingR: ['Wing.R', 'Aileron.R', 'Flap.R', 'NavLight.R'], tail: ['Hstab', 'Elevator', 'ElevatorTrim', 'Rudder'] },
    pts: [[-1.6, 0, 0], [-1, 0, -.6], [5.4, 0, .1], [6.4, 0, 1.9], [1.2, 0, -.66], [1.2, -5.4, .85], [1.2, 5.4, .85], [1.2, 0, 1], [5.7, -1.8, .4], [5.7, 1.8, .4]],
    gearZ: [-47.09, -43.67, -43.67], gearUp: -19.5, wheels: [[-.25, 0, -1.19], [1.37, -1.31, -1.03], [1.37, 1.31, -1.03]], con: [[3, 219, 0, 4, .4], [6, -8, 0, -24, .42], [7, 62, -12, -25, .42], [8, 62, 12, -25, .42], [9, -4.8, 0, 33, .5], [10, -52, 0, -33, .4], [11, 58, 0, 39, .6], [12, 235, 0, 79, .5]],
    scr: { l: [1.2, -5.4, .8], r: [1.2, 5.4, .8], t: [5.5, 0, .12], n: [-1.2, 0, -.6], b: [-.3, 0, -.62], bl: [1.5, -.4, -.65], br: [1.5, .4, -.65] }, lim: { g: 3.9, gBreak: 5.7, gNeg: -1.7, gNegBreak: -2.6, vne: 175, vBreak: 203 },
    snd: { rate: .0005, max: 2400, prop: .4, hp: 215 },
  },
  b738: {
    id: 'b738', name: 'Boeing 737-800', short: '737', tag: 'Airliner', text: 'Twin-jet airliner. Raise the gear and flaps after takeoff, plan the descent early.', spec: [['Engines', '2 × 27,300 lbf'], ['Top speed', '340 kt'], ['Climb rate', '3,500 ft/min'], ['Runway', '6,000 ft+']],
    jet: true, ap: true, yd: true, dir: './models/b738/', anim: A738, fdm: 'b738', files: { 'aircraft/b738/b738.xml': 'b738.xml', 'engine/CFM56.xml': 'CFM56.xml', 'engine/direct737.xml': 'direct737.xml' }, vrp: [779.92, 0, 3.09], pitch: 0, z: 0, icAgl: 9.3, icTheta: -.5, sit: 8.2, fuel: 8000, rig: 0, fi: true,
    k: 4.3, body: 21, wr: .57, tdk: 1.3, mix: () => 1,
    flaps: [0, .125, .375, .625, .875, 1], flapT: ['Up', '1', '5', '15', '30', '40'], vfe: (f) => f > .9 ? 165 : f > .65 ? 175 : f > .4 ? 200 : f > .02 ? 250 : 999, vs: T([[0, 141], [.375, 122], [.875, 109], [1, 104]]),
    v: { rot: 135, climb: '165–180', app: 140, vne: 340, fly: 220, thr: .445, trim: .21, fin: 145, finThr: .436, finFlap: .875, finTrim: .185, finD: 9000, toTrim: .14, toFlap: .375, final: 160, turb: '220–250', gear: 270 }, rpmMax: 2700,
    rt: { r: 2900, r1: 4800, r2: 4500, j1: 14000, j2: 7000, faf: 11000, out: 5200, up: 5.2, gate: 2.1, first: 2300, top: 39000 },
    eye: [-17.35, -.53, 1.27], view: [-.155, 70], wing: [11.5, -15.5, 4.2], glass: 'F:windows.ext', blades: [], prop: [0, 0, 0], disc: [0, 0, 0, .01, 2],
    lights: { l: [3.6, -17.03, 1.06], r: [3.6, 17.03, 1.06], t: [18.6, 0, 1.6], b: [0, 0, 2.62], sl: [3.7, -17.05, 1.08], sr: [3.7, 17.05, 1.08] },
    parts: A738.parts,
    pts: [[-19.4, 0, -.2], [-14, 0, -1.3], [0, 0, -1.55], [9, 0, -1.1], [17.5, 0, 9.5], [18.2, 0, 1.4], [-3.4, -5.1, -2.2], [-3.4, 5.1, -2.2], [4.2, -17.4, .5], [4.2, 17.4, .5], [18.5, -5.8, 2.5], [18.5, 5.8, 2.5], [-8, 0, 2.5]],
    gearZ: [-101.53, -109.79, -109.79], gearUp: -45, wheels: [[-15.5, 0, -2.4], [.29, -2.88, -2.5], [.29, 2.88, -2.5]], con: [[3, 1221, 0, -28.4, .4], [4, 945, -690, 21, .4], [5, 945, 690, 21, .4], [6, 734, 0, -58.7, .42], [7, 642, -202, -83.8, .42], [8, 642, 202, -83.8, .42], [9, 307, 0, 100, .5], [10, 32, 0, -13, .4], [11, 1134, 0, 101, .6], [12, 1475, 0, 393, .5]],
    scr: { l: [4.2, -17.4, .5], r: [4.2, 17.4, .5], t: [11.2, 0, -.8], n: [-17, 0, -1.1], b: [-1, 0, -1.5], bl: [-3.2, -5.13, -2.2], br: [-3.2, 5.13, -2.2] }, lim: { g: 2.9, gBreak: 4.1, gNeg: -1.2, gNegBreak: -2.1, vne: 345, vBreak: 410 },
    snd: { max: 100, hp: 24000 },
  },
  // fj: tek motorlu, elektronik kumandalı savaş uçağı. Flap ve trim kendiliğinden çalışır, gazın son %20'si art yakıcıdır.
  f16: {
    id: 'f16', name: 'F-16C', short: 'F-16', tag: 'Fighter jet', text: 'Fast and very agile. The computer handles flaps and trim. No weapons.', spec: [['Engine', '29,000 lbf'], ['Top speed', 'Mach 2'], ['Limit', '9 G'], ['Runway', '4,000 ft+']],
    jet: true, fj: true, yd: true, dir: './models/f16/', anim: A16, fdm: 'f16', files: { 'aircraft/f16/f16.xml': 'f16.xml', 'engine/F100-PW-229.xml': 'F100-PW-229.xml', 'engine/direct16.xml': 'direct16.xml' }, vrp: [-180, 0, 0], pitch: 0, z: 0, icAgl: 5.9, icTheta: -.3, sit: 5.5, fuel: 3000, rig: 0, fi: true,
    k: 1.45, mk: 4, body: 9, wr: .3, tdk: 1.3, aStall: 21, mix: () => 1, mil: .8, n1: (t) => 40 + 60 * Math.min(1, t / .8), n2: (t) => 53 + 47 * Math.min(1, t / .8),
    flaps: [0], flapT: ['Auto'], vfe: () => 999, vs: () => 110,
    v: { rot: 150, climb: '300–350', app: 155, vne: 800, fly: 350, thr: .44, trim: 0, fin: 175, finFuel: 1500, finThr: .32, finFlap: 0, finTrim: 0, finD: 9000, toTrim: 0, toFlap: 0, final: 200, turb: '300–350', gear: 300 }, rpmMax: 2700,
    rt: { r: 3000, j1: 9000, j2: 5000, faf: 11000, out: 5200, up: 7, gate: 2.1, first: 2600, top: 45000 },
    eye: [-4.105, 0, .855], view: [-.14, 62], wing: [3.6, -4.2, 1.5], glass: ['F:CanopyForwardOutside', 'F:CanopyBackOutside'], pilot: 'Y:', blades: [], prop: [0, 0, 0], disc: [0, 0, 0, .01, 2], ab: [5.3, 0, 0],
    lights: { l: [1.6, -4.6, .02], r: [1.6, 4.6, .02], t: [5.5, 0, 1.14], b: [5.32, 0, 3.24], sl: [1.7, -4.75, .02], sr: [1.7, 4.75, .02] },
    parts: A16.parts,
    pts: [[-7.6, 0, -.17], [-5, 0, -.55], [-2, 0, -.88], [.5, 0, -.8], [3, 0, -.6], [5.3, 0, -.4], [5.3, 0, .4], [1.6, -4.7, 0], [1.6, 4.7, 0], [2.4, -.6, -1.25], [2.4, .6, -1.25], [5.4, 0, 3.15], [-4.3, 0, 1.1], [1, 0, .85], [4.8, -2.8, -.24], [4.8, 2.8, -.24]],
    gearZ: [-72, -71.6, -71.6], gearUp: -34, wheels: [[-3.02, 0, -1.83], [.54, -1.22, -1.82], [.54, 1.22, -1.82]], con: [[3, -15, 0, -22, .4], [4, -121.3, -189, 0, .4], [5, -121.3, 189, 0, .4], [6, -190, 0, -40, .42], [7, -97.6, -24.8, -48, .42], [8, -97.6, 24.8, -48, .42], [9, -325, 0, 42, .5], [10, -486.6, 0, -8.7, .4], [11, -170, 0, 34, .6], [12, -27.2, 0, 123.2, .5]],
    scr: { l: [1.6, -4.7, 0], r: [1.6, 4.7, 0], t: [4.2, 0, -.56], n: [-7, 0, -.4], b: [-.2, 0, -.95], bl: [2.1, -.6, -1.2], br: [2.1, .6, -1.2] }, lim: { g: 9.4, gBreak: 12.5, gNeg: -4.8, gNegBreak: -7, vne: 800, vBreak: 880 },
    snd: { max: 100, hp: 17800 },
  },
};
// Seçili uçak. Bütün modüller aynı nesneyi okur; setPlane içeriğini değiştirir.
export const plane = { ...PLANES.c172 };
export function setPlane(id) { for (const k of Object.keys(plane)) delete plane[k]; Object.assign(plane, PLANES[id] || PLANES.c172); return plane; }
// Gaz yazısı: savaş uçağında %100 üstü art yakıcıdır
export const thrText = (t) => plane.fj && t > .82 ? 'AB ' + Math.max(1, Math.round((t - .8) * 500)) + '%' : Math.round(Math.min(1, t / (plane.mil || 1)) * 100) + '%';
