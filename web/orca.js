// One orca, ten long, head at +x. The giant is the same animal, built out of thousands of the small one.
import { add, clamp, cross, curve, face, mix, mul, random, step, sub, unit } from './gl.js';

const HIGH = curve([[0, 0.16], [0.06, 0.2], [0.14, 0.33], [0.26, 0.62], [0.4, 0.97], [0.54, 1.2], [0.67, 1.22], [0.79, 1.06], [0.88, 0.84], [0.945, 0.58], [0.982, 0.34], [1, 0.03]]);
const WIDE = curve([[0, 0.05], [0.06, 0.09], [0.14, 0.2], [0.26, 0.5], [0.4, 0.85], [0.54, 1.08], [0.67, 1.1], [0.79, 0.98], [0.88, 0.8], [0.945, 0.56], [0.982, 0.34], [1, 0.03]]);
const LIFT = curve([[0, 0.12], [0.3, 0.02], [0.6, 0], [0.8, -0.02], [0.95, -0.1], [1, -0.13]]);

const BLACK = [0.012, 0.014, 0.02], WHITE = [0.86, 0.9, 0.95], GREY = [0.2, 0.22, 0.27];
function paint(x, a) { // a: angle up from the middle of the side, -90 belly to 90 back
  const e = (x - 3.18) / 0.74, f = (a - 0.3 - (x - 3.18) * -0.16) / 0.21; if (e * e + f * f < 1) return WHITE;
  const s = (x + 1.35) / 0.95; if (a > 1.02 + s * 0.12 && s * s < 1 && a < 1.5) return GREY;
  const chin = step(2.2, 4.0, x) * 0.62, lobe = Math.exp(-(((x + 1.75) / 0.72) ** 2)) * 0.92, tail = step(-2.7, -3.6, x) * 0.35, chest = Math.exp(-(((x - 1.7) / 0.7) ** 2)) * -0.16;
  return a < -0.86 + chin + lobe + chest - tail ? WHITE : BLACK;
}

function mesh() { const p = [], n = [], c = [], i = []; return { p, n, c, i, grid(cols, rows, f, wrap) { const o = p.length / 3; for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) { const v = f(k / (cols - 1), r / (rows - 1)); p.push(...v[0]); c.push(...v[1]); n.push(0, 0, 0); } for (let r = 0; r < rows - 1; r++) for (let k = 0; k < cols - 1; k++) { const a = o + r * cols + k, b = wrap && k === cols - 2 ? o + r * cols : a + 1; i.push(a, a + cols, b, b, a + cols, b + cols); } }, done() { for (let t = 0; t < i.length; t += 3) { const [a, b, d] = [i[t], i[t + 1], i[t + 2]].map((v) => p.slice(v * 3, v * 3 + 3)), m = cross(sub(b, a), sub(d, a)); for (const v of [i[t], i[t + 1], i[t + 2]]) for (let k = 0; k < 3; k++) n[v * 3 + k] += m[k]; } for (let v = 0; v < n.length; v += 3) { const m = unit([n[v], n[v + 1], n[v + 2]]); n[v] = m[0]; n[v + 1] = m[1]; n[v + 2] = m[2]; } return { p: new Float32Array(p), n: new Float32Array(n), c: new Float32Array(c), i: new Uint32Array(i) }; } }; }

// a fin: a leaf shaped blade from `root`, growing along `out`, its width along `back`
function fin(m, { root, out, back, span, chord, sweep, thick, under }, q) {
  const flat = unit(cross(out, back));
  m.grid(q * 2 + 1, q + 1, (k, v) => { const a = k * Math.PI * 2, w = chord(v), s = Math.cos(a), t = Math.sin(a) * thick * (1 - v * 0.75) * Math.sqrt(Math.max(0, w)), at = add(add(add(root, mul(out, span * v)), mul(back, sweep(v) - s * w * 0.5)), mul(flat, t)); return [at, under && Math.sin(a) * under > 0.15 && Math.abs(s) < 0.93 ? WHITE : BLACK]; }, true);
}

export function orca(q, own = false) { // q: how fine, 1 for the shoal, 6 for the giant; own: the shader paints the skin, sharp at any size
  const m = mesh(), around = 8 * q + 1, along = 12 * q + 1;
  m.grid(around, along, (k, v) => { const u = 1 - Math.pow(1 - v, 1.25) * 1, x = u * 10 - 5, t = k * Math.PI * 2 - Math.PI / 2, y = Math.sin(t), z = Math.cos(t), sq = 0.92; return [[x, LIFT(u) + HIGH(u) * Math.sign(y) * Math.abs(y) ** sq, WIDE(u) * Math.sign(z) * Math.abs(z) ** sq], own ? [-1, Math.asin(clamp(y, -1, 1)), x] : paint(x, Math.asin(y))]; }, true);
  const f = Math.max(3, 3 * q), leaf = (w, tip) => (v) => w * (1 - v) ** tip;
  fin(m, { root: [0.45, 1.02, 0], out: unit([-0.16, 1, 0]), back: [-1, 0, 0], span: 2.15, chord: (v) => 1.55 * (1 - v) ** 0.72 * (1 - 0.18 * Math.sin(v * 3)), sweep: (v) => 0.25 + v * v * 0.55, thick: 0.11 }, f);
  for (const z of [1, -1]) {
    fin(m, { root: [1.9, -0.55, z * 0.78], out: unit([-0.34, -0.5, z * 0.86]), back: unit([-1, 0.02, -z * 0.2]), span: 1.95, chord: (v) => 0.72 + 0.62 * Math.sin(Math.min(1, v * 1.02) * Math.PI) ** 0.7 * (v < 0.5 ? 1 : 1) - 0.72 * v ** 5, sweep: (v) => v * 0.25, thick: 0.1 }, f);
    fin(m, { root: [-4.72, 0.12, z * 0.02], out: unit([-0.3, 0, z]), back: [-1, 0, 0], span: 1.62, chord: leaf(1.02, 0.62), sweep: (v) => 0.05 + v * 0.42 + v * v * 0.25, thick: 0.09, under: z }, f);
  }
  return m.done();
}

// `count` places on the giant's skin, evenly spread, each with the way a small orca should lie there
export function skin(big, count, seed = 7) {
  const next = random(seed), { p, i } = big, total = new Float64Array(i.length / 3); let sum = 0;
  const v = (k) => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
  for (let t = 0; t < total.length; t++) { const a = v(i[t * 3]), m = cross(sub(v(i[t * 3 + 1]), a), sub(v(i[t * 3 + 2]), a)); sum += Math.hypot(...m) / 2; total[t] = sum; }
  const pick = () => { const want = next() * sum; let lo = 0, hi = total.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (total[m] < want) lo = m + 1; else hi = m; } const [a, b, d] = [v(i[lo * 3]), v(i[lo * 3 + 1]), v(i[lo * 3 + 2])]; let r = next(), s = next(); if (r + s > 1) { r = 1 - r; s = 1 - s; } return { at: add(a, add(mul(sub(b, a), r), mul(sub(d, a), s))), n: unit(cross(sub(b, a), sub(d, a))), c: big.c.slice(i[lo * 3] * 3, i[lo * 3] * 3 + 3) }; };
  let gap = Math.sqrt(sum / count) * 0.86; const cells = new Map(), kept = [], key = (a) => a.map((x) => Math.floor(x / gap0)).join(), gap0 = gap;
  const near = (a) => { const c = a.map((x) => Math.floor(x / gap0)); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const o of cells.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) if (Math.hypot(o[0] - a[0], o[1] - a[1], o[2] - a[2]) < gap) return true; return false; };
  for (let tries = 0, miss = 0; kept.length < count && tries < 4e6; tries++) { const one = pick(); if (near(one.at)) { if (++miss > 400) { gap *= 0.97; miss = 0; } continue; } miss = 0; const k = key(one.at); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(one.at); kept.push(one); }
  for (const o of kept) { const along = unit(sub([1, 0, 0], mul(o.n, o.n[0]))); o.turn = face(along, o.n); o.wag = next() * 6.28; o.size = mix(0.85, 1.15, next()); }
  return kept;
}
