// Everything that is lettering: the numbers over the film, the chrome words, and the print on the card.
import { clamp, mix, random, step } from './gl.js';

const W = 1080, H = 1350, SANS = 'Geist, "Segoe UI", sans-serif', MONO = '"JetBrains Mono", monospace';
const PINK = '#ff5ccb', CYAN = '#6fe0ff', WHITE = '#f8f9fb', GREY = '#a9acb8';
const full = (n) => Math.round(n).toLocaleString('en-US');
export const short = (n) => { const [v, u] = n >= 1e12 ? [n / 1e12, 'trillion'] : n >= 1e9 ? [n / 1e9, 'billion'] : n >= 1e6 ? [n / 1e6, 'million'] : [n, '']; return `${u && v < 10 ? v.toFixed(1).replace(/\.0$/, '') : full(v)}${u ? ` ${u}` : ''}`; };
// how a thing arrives: past its place and back
const arrive = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2);

// the card, in hundredths of a unit
export const CARD = { w: 940, h: 1170, window: [34, 86, 906, 470], title: 548, stars: { x: 536, y: 632, gap: 62, r: 29 }, lines: 724, gap: 96, strip: 1092 };

// the app icons of OMP and Orca, untouched, from their own repositories (both MIT)
const icon = async (name) => { const i = new Image(); i.src = new URL(`./logos/${name}.png`, import.meta.url).href; await i.decode(); return i; };
const [OMP, ORCA] = await Promise.all(['omp', 'orca'].map(icon));

export function words(g, data, T) {
  const tools = (g) => {
    const font = (size, weight = 600, face = SANS) => { g.font = `${weight} ${size}px ${face}`; };
    const fit = (s, size, wide, weight, face) => { font(size, weight, face); while (size > 14 && g.measureText(s).width > wide) font(--size, weight, face); return size; };
    const text = (s, x, y, color, show = 1) => { if (show <= 0) return; g.globalAlpha = clamp(show); g.fillStyle = color; g.fillText(s, x, y); g.globalAlpha = 1; };
    // numbers in a line wear the colour, the rest stays white
    const line = (s, x, y, size, wide, tint) => { fit(s, size, wide, 620); for (const part of s.split(/(\d[\d,.]*\d|\d)/)) { g.fillStyle = /^\d/.test(part) ? tint : WHITE; g.fillText(part, x, y); x += g.measureText(part).width; } };
    // one line if it fits, else two that are about as long
    const wrap = (s, size, wide) => { font(size, 760); if (g.measureText(s).width <= wide) return [s]; const w = s.split(' '); let best = [s], least = 1e9; for (let k = 1; k < w.length; k++) { const two = [w.slice(0, k).join(' '), w.slice(k).join(' ')], m = Math.max(...two.map((q) => g.measureText(q).width)); if (m < least) { least = m; best = two; } } return best; };
    return { font, fit, text, line, wrap };
  };
  const { font, fit, text } = tools(g);
  const shade = (y0, y1, a) => { const c = g.createLinearGradient(0, y0, 0, y1); c.addColorStop(0, `rgba(3,2,8,${a})`); c.addColorStop(1, 'rgba(3,2,8,0)'); g.fillStyle = c; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
  // a number whose digits roll like a counter
  const rolling = (value, x, y, size, color, show) => { const s = full(Math.floor(value)); g.globalAlpha = show; g.fillStyle = color; for (const [i, c] of [...s].entries()) { const w = /\d/.test(c) ? size * 0.605 : size * 0.29; if (i === s.length - 1 && value % 1 > 0.02) { const k = step(0.55, 1, value % 1); g.save(); g.beginPath(); g.rect(x - 4, y - size * 0.76, w + 8, size * 0.8); g.clip(); g.fillText(c, x, y - k * size); g.fillText(String((Number(c) + 1) % 10), x, y + (1 - k) * size); g.restore(); } else g.fillText(c, x + (/\d/.test(c) ? 0 : size * 0.02), y); x += w; } g.globalAlpha = 1; return x; };

  const sheet = document.createElement('canvas'); sheet.width = CARD.w * 1.5; sheet.height = CARD.h * 1.5; const c = sheet.getContext('2d'), p = tools(c), base = document.createElement('canvas'); base.width = sheet.width; base.height = sheet.height;
  { // the part of the print that never changes
    const b = base.getContext('2d'), next = random(5), [x0, y0, x1, y1] = CARD.window; b.scale(1.5, 1.5); b.beginPath(); b.roundRect(0, 0, CARD.w, CARD.h, 46); b.clip();
    const all = b.createLinearGradient(0, 0, 0, CARD.h); all.addColorStop(0, '#12101f'); all.addColorStop(0.45, '#0b0a14'); all.addColorStop(1, '#150a1a'); b.fillStyle = all; b.fillRect(0, 0, CARD.w, CARD.h);
    b.save(); b.beginPath(); b.roundRect(x0, y0, x1 - x0, y1 - y0, 26); b.clip(); const sky = b.createLinearGradient(0, y0, 0, y1); sky.addColorStop(0, '#0a0a22'); sky.addColorStop(0.6, '#2c1a72'); sky.addColorStop(1, '#7a3bd0'); b.fillStyle = sky; b.fillRect(x0, y0, x1 - x0, y1 - y0);
    const sun = b.createRadialGradient(560, 330, 20, 560, 330, 300); sun.addColorStop(0, 'rgba(255,190,240,0.95)'); sun.addColorStop(0.3, 'rgba(255,92,203,0.55)'); sun.addColorStop(1, 'rgba(255,92,203,0)'); b.fillStyle = sun; b.fillRect(x0, y0, x1 - x0, y1 - y0);
    for (let k = 0; k < 420; k++) { b.fillStyle = `rgba(${next() < 0.5 ? '255,200,245' : '160,225,255'},${0.15 + next() * 0.75})`; const s = 0.8 + next() * 2; b.fillRect(x0 + next() * (x1 - x0), y0 + next() ** 1.4 * (y1 - y0) * 0.75, s, s); }
    for (const [lift, a, b1] of [[0, '#6d1b9c', '#1d0a3e'], [34, '#c2329f', '#360b45'], [74, '#ff4fc8', '#470a3f']]) { const top = (x) => y1 - 118 + lift + 26 * Math.sin(x * 0.0085 + lift * 0.09) + 12 * Math.sin(x * 0.021 + lift); const f = b.createLinearGradient(0, y1 - 130 + lift, 0, y1); f.addColorStop(0, a); f.addColorStop(1, b1); b.fillStyle = f; b.beginPath(); b.moveTo(x0, y1); for (let x = x0; x <= x1; x += 6) b.lineTo(x, top(x)); b.lineTo(x1, y1); b.fill(); b.strokeStyle = 'rgba(190,220,255,0.75)'; b.lineWidth = 2.4; b.beginPath(); for (let x = x0; x <= x1; x += 6) b[x === x0 ? 'moveTo' : 'lineTo'](x, top(x)); b.stroke(); for (let k = 0; k < 700; k++) { const x = x0 + next() * (x1 - x0), y = top(x) + 3 + next() ** 1.6 * 90; b.fillStyle = `rgba(255,${150 + next() * 90 | 0},235,${next() * 0.7})`; b.fillRect(x, y, 1.8, 1.8); } }
    b.restore(); b.strokeStyle = 'rgba(255,255,255,0.22)'; b.lineWidth = 2; b.beginPath(); b.roundRect(x0, y0, x1 - x0, y1 - y0, 26); b.stroke();
    const glow = b.createLinearGradient(0, CARD.strip - 70, 0, CARD.h); glow.addColorStop(0, 'rgba(255,79,200,0)'); glow.addColorStop(1, 'rgba(255,79,200,0.26)'); b.fillStyle = glow; b.fillRect(0, CARD.strip - 70, CARD.w, 200);
    // the empty places under the gold stars
    for (let n = 0; n < 5; n++) { const { x, y, gap, r } = CARD.stars; b.beginPath(); for (let k = 0; k < 10; k++) { const a = (k * Math.PI) / 5, q = k % 2 ? r * 0.46 : r; b[k ? 'lineTo' : 'moveTo'](x + n * gap + Math.sin(a) * q, y - Math.cos(a) * q); } b.closePath(); b.fillStyle = 'rgba(255,255,255,0.07)'; b.fill(); b.strokeStyle = 'rgba(255,255,255,0.28)'; b.lineWidth = 1.6; b.stroke(); }
  }
  // the sky in the window changes with every joke
  const skies = ['none', 'hue-rotate(-78deg) saturate(1.15)', 'hue-rotate(62deg) saturate(1.3)'].map((f) => { if (f === 'none') return base; const k = document.createElement('canvas'), q = k.getContext('2d'), [x0, y0, x1, y1] = CARD.window; k.width = base.width; k.height = base.height; q.drawImage(base, 0, 0); q.scale(1.5, 1.5); q.beginPath(); q.roundRect(x0, y0, x1 - x0, y1 - y0, 26); q.clip(); q.filter = f; q.drawImage(base, 0, 0, CARD.w, CARD.h); return k; });

  const crew = data.agents === 1 ? 'agent' : 'agents';
  // the two icons lean back, run into each other on the beat and are gone in the flash. Flat pictures over the film, so their colours stay the real ones
  const logos = (t) => {
    const hit = t - T.crash, gone = clamp(hit / 0.045); if (gone >= 1) return;
    const pair = data.orca ? [[OMP, 'OMP', -1], [ORCA, 'ORCA', 1]] : [[OMP, 'OMP', 0]], back = step(-0.55, -0.2, hit), rush = clamp((hit + 0.2) / 0.2) ** 3, near = step(-0.12, -0.3, hit), y = 146 + 5 * Math.sin(t * 2.6), size = 200 * (1 + 0.3 * gone);
    for (const [picture, label, side] of pair) {
      const x = W / 2 + side * (238 + 40 * back - 178 * rush), top = side ? y : y - 40 * back + 190 * rush, turn = side ? side * (0.03 * Math.sin(t * 2.4) + 0.2 * back - 0.34 * rush) : 0.03 * Math.sin(t * 2.4);
      g.save(); g.globalAlpha = 1 - gone; g.translate(x, top); g.rotate(turn); g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 34; g.shadowOffsetY = 10; g.drawImage(picture, -size / 2, -size / 2, size, size); g.restore();
      font(27, 620, MONO); text(label, x, 292, WHITE, near);
    }
    if (data.orca) { font(76, 700); text('×', W / 2, y + 24, WHITE, near); }
  };
  return {
    // one word, tight on its own canvas, ready to become chrome
    letters(s, size = 420) { const k = document.createElement('canvas'), q = k.getContext('2d'), set = () => { q.font = `900 ${size}px ${SANS}`; q.letterSpacing = `${-size * 0.035}px`; }; set(); k.width = Math.ceil(q.measureText(s).width + size * 0.24); k.height = Math.ceil(size * 1.02); set(); q.textBaseline = 'alphabetic'; q.fillStyle = '#fff'; q.fillText(s, size * 0.13, size * 0.87); return k; },
    print(t) {
      const act = T.acts.filter((a) => t >= a).length - 1, all = t >= T.full, scene = all || act < 0 ? 0 : act;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, sheet.width, sheet.height); c.drawImage(skies[scene], 0, 0); c.setTransform(1.5, 0, 0, 1.5, 0, 0); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
      p.font(24, 640, MONO); p.text('PERFORMANCE REVIEW', 40, 62, CYAN); c.textAlign = 'right'; p.fit(data.handle, 24, 250, 560, MONO); p.text(data.handle, CARD.w - 40, 62, GREY); c.textAlign = 'left';
      p.fit(data.aka, 31, 430, 520); p.text(data.aka, 40, CARD.stars.y + 11, GREY);
      const lost = t >= T.star, knock = Math.max(Math.exp(-Math.max(0, t - T.star) * 6) * (lost ? 1 : 0), t > T.full ? 0.7 * Math.exp(-Math.max(0, t - T.full - 0.25) * 6) : 0); c.save(); c.translate(CARD.w - 40, CARD.stars.y + 14); c.scale(1 + knock * 0.5, 1 + knock * 0.5); c.textAlign = 'right'; p.font(46, 780); p.text((lost ? data.stars : Math.ceil(data.stars)).toFixed(1), 0, 0, knock > 0.05 ? PINK : WHITE, step(T.card + 0.8, T.card + 1, t)); c.restore();
      if (all) data.lines.forEach(([good, bad], i) => { // the whole card, everything at once: the picture people keep
        const y = CARD.lines + i * CARD.gap; if (i) { c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(40, y - 45, CARD.w - 80, 1.4); }
        p.font(36, 760, MONO); c.fillStyle = CYAN; c.fillText('+', 42, y + 1); p.line(good, 82, y, 36, 818, CYAN); p.font(36, 760, MONO); c.fillStyle = PINK; c.fillText('-', 42, y + 43); p.line(bad, 82, y + 42, 36, 818, PINK);
      }); else if (act >= 0) { // one joke at a time, as big as the card allows
        const [good, bad] = act === T.acts.length - 1 ? data.lines.at(-1) : data.lines[act], from = T.acts[act], a = arrive((t - from + 0.05) / 0.32), b = clamp((t - from - T.con) / 0.1), size = 68, run = (s, x, y, tint, gone) => { p.font(size, 760); c.letterSpacing = '-1.5px'; for (const part of s.split(/(\d[\d,.]*\d|\d)/)) { c.fillStyle = /^\d/.test(part) ? tint : WHITE; if (gone && part) { x += c.measureText(part[0]).width; c.fillText(part.slice(1), x, y); x -= c.measureText(part[0]).width; } else c.fillText(part, x, y); x += c.measureText(part).width; gone = false; } c.letterSpacing = '0px'; };
        c.save(); c.translate(-60 * (1 - a), 0); c.globalAlpha = clamp((t - from + 0.05) / 0.1) * mix(1, 0.62, b); p.font(size, 800, MONO); c.fillStyle = CYAN; c.fillText('+', 36, 756); p.wrap(good, size, 820).forEach((s, i) => run(s, 96, 754 + i * 76, CYAN)); c.restore();
        if (b > 0) { const k = mix(1.4, 1, b * b); c.save(); c.translate(96, 934); c.scale(k, k); c.rotate((1 - b) * -0.03); c.globalAlpha = b; p.font(size, 800, MONO); c.fillStyle = PINK; c.fillText('-', -60, 2); p.wrap(bad, size, 820).forEach((s, i) => run(s, 0, i * 76, PINK, !i && act === T.acts.length - 1 && t >= T.pop)); c.restore(); }
      }
      const s = step(T.card + 0.9, T.card + 1.3, t); if (s > 0) { c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(40, CARD.strip - 4, (CARD.w - 80) * s, 1.6); p.font(47, 800); c.letterSpacing = '-1.4px'; p.text(`${short(data.tokens)} tokens`, 40, CARD.strip + 48, WHITE, s); c.letterSpacing = '0px'; c.textAlign = 'right'; p.font(33, 640); p.text(`${full(data.agents)} ${crew}`, CARD.w - 40, CARD.strip + 46, CYAN, s); c.textAlign = 'left'; }
      return sheet;
    },
    draw(t) {
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
      if (t < T.plunge) {
        const u = t - T.title, out = step(T.plunge - 0.25, T.plunge - 0.6, t) * step(-0.02, 0.06, u), n = data.tokens * (1 - (1 - clamp((u + 0.25) / 1.3)) ** 4), big = short(data.tokens), hit = 1 + 0.16 * Math.exp(-Math.max(0, u) * 11), name = step(T.title - 0.05, T.title - 0.2, t);
        if (name > 0) { g.textAlign = 'center'; font(33, 520, MONO); text(data.handle, W / 2, H - 70, WHITE, name); logos(t); g.textAlign = 'left'; }
        shade(0, 470, 0.8 * out); shade(H, H - 230, 0.8 * out);
        g.save(); g.translate(60, 172); g.scale(hit, hit); g.translate(-60, -172); const size = fit(big, 150, 950, 820); g.letterSpacing = `${-size * 0.045}px`; font(size, 820); text(big, 60, 172, WHITE, out); g.letterSpacing = '-2px'; font(76, 720); text(`tokens in ${data.period}`, 64, 258, WHITE, out); g.letterSpacing = '0px'; g.restore();
        font(33, 520, MONO); text(full(n), 66, 322, PINK, out); font(29, 520, MONO); text(`1 dot = ${short(data.perDot)} token${data.perDot > 1 ? 's' : ''}`, 66, H - 70, CYAN, out * step(0.2, 0.5, u));
      } else if (t < T.breach) {
        const a = step(T.plunge + 0.65, T.plunge + 1.0, t) * step(T.land - 0.1, T.land - 0.5, t); if (a > 0) {
          const n = data.agents * (1 - (1 - clamp((t - T.plunge - 0.6) / 2.6)) ** 3); shade(0, 440, 0.72 * a); font(168, 820); rolling(n >= data.agents - 0.5 ? data.agents : n, 56, 190, 168, WHITE, a); font(76, 720); g.letterSpacing = '-2px'; text(`${crew} sent to work`, 64, 274, WHITE, a); g.letterSpacing = '0px'; font(29, 520, MONO); shade(H, H - 200, 0.6 * a); text(data.perOrca > 1 ? `1 orca = ${full(data.perOrca)} agents` : '1 orca = 1 agent', 66, H - 70, CYAN, a); }
      } else if (t < T.card) {
        const a = step(T.word2 + 0.3, T.word2 + 0.6, t) * step(T.splash, T.splash - 0.3, t); shade(H, H - 300, 0.75 * a); font(33, 520, MONO); text('my boss type, according to my agents', 64, H - 74, WHITE, a);
      } else {
        const k = arrive((t - T.command) / 0.4); if (k > 0) { font(31, 620, MONO); const shown = data.command.slice(0, Math.ceil(data.command.length * clamp((t - T.command - 0.15) / 0.9))), wide = g.measureText(data.command).width + 104, x = (W - wide) / 2, y = 1300 + (1 - k) * 90; g.fillStyle = 'rgba(8,8,13,0.92)'; g.beginPath(); g.roundRect(x, y - 43, wide, 66, 33); g.fill(); g.strokeStyle = 'rgba(255,92,203,0.75)'; g.lineWidth = 2; g.stroke(); text('$', x + 32, y, PINK); text(shown, x + 66, y, WHITE); if (t % 0.7 < 0.4) { g.fillStyle = PINK; g.fillRect(x + 70 + g.measureText(shown).width, y - 24, 14, 30); } }
      }
    },
  };
}
