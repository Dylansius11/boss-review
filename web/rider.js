// The rider. Any profile picture becomes a block head; the body is a set of stiff block pieces on real joints,
// so it bends like a body and never flickers.
import { about, add, both, clamp, cross, dot, face, lin, mix, mul, spin, sub, unit } from './gl.js';

const SKIN = lin('#f2bc91'), SHADE = lin('#cc8a5e'), INK = lin('#1b1b24'), CLOTH = lin('#262633'), SOLE = lin('#f4f6fa');

export const cube = (() => { const p = [], n = [], c = [], i = []; for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const o = p.length / 3, u = (ax + 1) % 3, v = (ax + 2) % 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0], m = [0, 0, 0]; q[ax] = s * 0.5; q[u] = a * 0.5 * s; q[v] = b * 0.5; m[ax] = s; p.push(...q); n.push(...m); c.push(1, 1, 1); } i.push(o, o + 1, o + 2, o, o + 2, o + 3); } return { p: new Float32Array(p), n: new Float32Array(n), c: new Float32Array(c), i: new Uint32Array(i) }; })();

// picture: 32 by 32 pixels. A flat backdrop is cut away; a photo stays whole and becomes a square block head.
export function head(px, size = 32) {
  const at = (x, y) => { const k = (y * size + x) * 4; return [px[k], px[k + 1], px[k + 2]]; }, off = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]), back = at(0, 0), edge = [];
  for (let k = 0; k < size; k++) edge.push([k, 0], [0, k], [size - 1, k]);
  const flat = edge.filter(([x, y]) => off(at(x, y), back) < 60).length > edge.length * 0.62, gone = new Uint8Array(size * size);
  if (flat) { const todo = edge.filter(([x, y]) => off(at(x, y), back) < 60); while (todo.length) { const [x, y] = todo.pop(); if (x < 0 || y < 0 || x >= size || y >= size || gone[y * size + x] || off(at(x, y), back) >= 90) continue; gone[y * size + x] = 1; todo.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]); } }
  // the shoulders are not part of the head: stop at the narrowest row in the lower part
  let last = size - 1; if (flat) { let least = 99; for (let y = Math.floor(size * 0.72); y < size * 0.95; y++) { let w = 0; for (let x = 0; x < size; x++) w += !gone[y * size + x]; if (w && w < least) { least = w; last = y - 1; } } }
  const on = (x, y) => x >= 0 && y >= 0 && x < size && y <= last && !gone[y * size + x], cells = [], wide = [size, 0], tall = [size, 0];
  for (let y = 0; y <= last; y++) for (let x = 0; x < size; x++) if (on(x, y)) { wide[0] = Math.min(wide[0], x); wide[1] = Math.max(wide[1], x); tall[0] = Math.min(tall[0], y); tall[1] = Math.max(tall[1], y); }
  const mid = (wide[0] + wide[1]) / 2, high = tall[1] - tall[0] + 1, thick = (x, y) => { let d = 9; for (let r = 1; r < 9; r++) if (!on(x + r, y) || !on(x - r, y) || !on(x, y + r) || !on(x, y - r)) { d = r; break; } return Math.round(3.4 + 6.2 * Math.sqrt(1 - (1 - Math.min(1, d / 7)) ** 2)); };
  const deep = new Int8Array(size * size); for (let y = 0; y <= last; y++) for (let x = 0; x < size; x++) if (on(x, y)) deep[y * size + x] = flat ? thick(x, y) : 9;
  const dark = (c) => c[0] + c[1] + c[2] < 330;
  for (let y = tall[0]; y <= tall[1]; y++) for (let x = wide[0]; x <= wide[1]; x++) if (on(x, y)) {
    const d = deep[y * size + x], c = at(x, y), hair = !flat || dark(c) || y < tall[0] + high * 0.5; let side = c; if (flat && !dark(c)) side = [242, 188, 145];
    for (let z = -d; z <= d; z++) {
      const cover = z > -d && z < d && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => on(x + a, y + b) && deep[(y + b) * size + x + a] >= Math.abs(z)); if (cover) continue;
      const col = z >= d - 1 ? c : z < 1 && hair ? [22, 22, 32] : side; cells.push([x - mid, tall[1] - y, z, ...lin(`#${col.map((v) => v.toString(16).padStart(2, '0')).join('')}`)]);
    }
  }
  // how loose each block is: 0 at the chin, 1 at the tips of the hair
  for (const c of cells) c.push(flat ? clamp((c[1] / high - 0.52) / 0.48) ** 1.5 : 0);
  return { cells, high };
}

// a stiff piece along +y, from 0 to `len`, round at both ends
function piece(len, r0, r1, paint, flat = [1, 1]) {
  const out = [], on = (x, y, z) => { const k = clamp(y / (len || 1)), r = mix(r0, r1, k), dy = y - k * len; return (x * flat[0]) ** 2 + dy * dy + (z * flat[1]) ** 2 < r * r; }, m = Math.ceil(Math.max(r0, r1) / Math.min(...flat)) + 1;
  for (let y = -m; y <= len + m; y++) for (let x = -m; x <= m; x++) for (let z = -m; z <= m; z++) if (on(x, y, z) && !(on(x + 1, y, z) && on(x - 1, y, z) && on(x, y + 1, z) && on(x, y - 1, z) && on(x, y, z + 1) && on(x, y, z - 1))) out.push([x, y, z, ...(typeof paint === 'function' ? paint(x, y, z) : paint)]);
  return out;
}
const THIGH = 8.4, SHIN = 8.4, ARM = 6.6, FORE = 6.4;
const PART = {
  hips: piece(3, 4.9, 5.0, CLOTH, [0.94, 1.12]), torso: piece(8.5, 5.0, 5.6, INK, [0.92, 1.25]), neck: piece(4, 2.5, 2.4, SHADE),
  thigh: piece(THIGH, 3.7, 3.3, (x, y) => (y < 6 ? CLOTH : SKIN)), shin: piece(SHIN - 1, 2.6, 2.3, SKIN), foot: piece(6, 2.9, 2.7, (x, y, z) => (z < -1.2 ? SOLE : INK), [1, 1.15]),
  arm: piece(ARM, 3.0, 2.3, (x, y) => (y < 4.2 ? INK : SKIN)), fore: piece(FORE - 1.4, 2.2, 1.9, SKIN), hand: piece(1.2, 2.5, 2.4, SKIN),
};
// a turn whose +y runs along `d` and whose +z looks toward `z`
const along = (d, z) => both(face(d, cross(z, d)), [0, 0, -Math.SQRT1_2, Math.SQRT1_2]);
function joint(a, b, l0, l1, pole) { const d = sub(b, a), n = Math.min(Math.hypot(...d), (l0 + l1) * 0.999), u = unit(d), k = (l0 * l0 - l1 * l1 + n * n) / (2 * n), h = Math.sqrt(Math.max(0, l0 * l0 - k * k)), p = unit(sub(pole, mul(u, dot(pole, u)))); return { mid: add(a, add(mul(u, k), mul(p, h))), end: add(a, mul(u, n)) }; }

// pose: low 0..1 sit depth, lean along the board, sway forward and back, twist of the chest, up1 and up2 arms 0..1 (front, back arm),
// reach (arms wide), turn and nod of the head, hair [x, z], feet apart, float 0..1 legs hang loose
export function body(p, face32, put) {
  const wide = p.feet ?? 9.2, hip = [p.lean * 3.4, mix(16.6, 9.6, p.low) + (p.lift ?? 0), -p.sway * 2.4 - 1.5 * p.low], back = both(about([0, 0, 1], -p.lean * 0.42 - (p.roll ?? 0)), about([1, 0, 0], p.sway * 0.55 + p.low * 0.34)), chestTurn = both(back, about([0, 1, 0], p.twist ?? 0));
  const on = (cells, at, q) => { for (const c of cells) put(add(at, spin(q, c)), q, c[3], c[4], c[5]); }, chest = add(hip, spin(back, [0, 11.5, 0]));
  on(PART.hips, hip, back); on(PART.torso, add(hip, spin(back, [0, 3.4, 0])), chestTurn); on(PART.neck, chest, chestTurn);
  for (const s of [1, -1]) {
    const loose = p.float ?? 0, foot = [mix(s * wide, s * 4 + 2 * Math.sin((p.t ?? 0) * 2.2 + s), loose), mix(2.6, -1 + 2.4 * Math.sin((p.t ?? 0) * 2.6 + s * 1.5), loose), mix(0, -3 + 3 * Math.cos((p.t ?? 0) * 2.6 + s * 1.5), loose)], root = add(hip, spin(back, [s * 2.7, -0.4, 0]));
    const knee = joint(root, foot, THIGH, SHIN, [s * 0.75, 0.25, 1]); on(PART.thigh, root, along(unit(sub(knee.mid, root)), [0, 0, 1])); on(PART.shin, knee.mid, along(unit(sub(knee.end, knee.mid)), [0, 0, 1]));
    on(PART.foot, add(knee.end, [0, -0.2, -2.0]), loose > 0.5 ? along(unit([0.1 * s, -0.7, 0.7]), [0, 1, 0]) : along([s * 0.12, 0, 1], [0, 1, 0]));
    const up = s > 0 ? p.up1 : p.up2, root2 = add(chest, spin(chestTurn, [s * 5.4, -0.6, 0])), swing = s > 0 ? p.arm1 ?? 0 : p.arm2 ?? 0, r = p.reach ?? 1;
    const low = [s * 11.6 * r, -2.2 + swing * 4.4, 4.6], high = [s * 8.6, 9.4 + swing * 1.6, 3.4], want = add(root2, spin(chestTurn, up > 0 ? [mix(low[0], high[0], up), mix(low[1], high[1], up) + Math.sin(clamp(up) * Math.PI) * 1.5, mix(low[2], high[2], up) + Math.sin(clamp(up) * Math.PI) * 4] : low)), elbow = joint(root2, want, ARM, FORE, spin(chestTurn, up > 0.5 ? [s, 0.1, 0.25] : [s * 0.25, -1, -0.35]));
    on(PART.arm, root2, along(unit(sub(elbow.mid, root2)), [0, 0, 1])); const q = along(unit(sub(elbow.end, elbow.mid)), [0, 0, 1]); on(PART.fore, elbow.mid, q); on(PART.hand, add(elbow.mid, spin(q, [0, FORE - 0.6, 0])), q);
  }
  // the head stays level while the chest bends, the way people do it
  const hq = both(both(chestTurn, about([0, 1, 0], p.turn ?? 0)), both(about([1, 0, 0], (p.nod ?? 0) - 0.95 * (p.sway * 0.55 + p.low * 0.34)), about([0, 0, 1], (p.tilt ?? 0) + p.lean * 0.25))), from = add(chest, spin(chestTurn, [0, 4.4, 0.4])), hair = p.hair ?? [0, 0];
  for (const c of face32.cells) { const k = c[6]; put(add(from, spin(hq, [c[0] + hair[0] * k * 5, c[1] - (hair[0] ** 2 + hair[1] ** 2) * k * 1.6, c[2] + hair[1] * k * 5])), hq, c[3], c[4], c[5]); }
}
