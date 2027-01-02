import { around, env, far, slopes } from './yer.js';
const K = { around, far, slopes };
onmessage = async ({ data: m }) => { Object.assign(env, m.env); try { const r = await K[m.k](m.a), T = new Set(); for (const v of Object.values(r)) if (v?.buffer) T.add(v.buffer); postMessage({ id: m.id, r }, [...T]); } catch (e) { postMessage({ id: m.id, e: String(e?.message || e) }); } };
