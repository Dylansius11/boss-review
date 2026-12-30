// The page: play the film, put your own face on it, save it. Everything happens in this tab.
import { film } from './film.js';
import { save } from './mp4.js';
import { short } from './words.js';

const $ = (id) => document.getElementById(id), canvas = document.querySelector('#screen canvas'), sound = new Audio('audio/film.aac'), CARD_AT = 24.2;
const note = (text = '', bad = false) => { $('note').textContent = text; $('note').className = bad ? 'bad' : ''; };
const give = (blob, name) => { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };

// 32 by 32 pixels are enough for a head made of blocks
const small = $('face').getContext('2d', { willReadFrequently: true });
function crop(img) { const s = Math.min(img.width, img.height); small.imageSmoothingQuality = 'high'; small.clearRect(0, 0, 32, 32); small.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 32, 32); return small.getImageData(0, 0, 32, 32).data; }
// somebody without a picture still gets a face
function nobody() {
  const box = (color, ...at) => { small.fillStyle = color; for (const [x, y, w, h] of at) small.fillRect(x, y, w, h); };
  box('#3fd0f5', [0, 0, 32, 32]); box('#1b1b24', [8, 4, 16, 3], [6, 7, 20, 7], [6, 14, 3, 5], [23, 14, 3, 5]); box('#f2bc91', [9, 12, 14, 14], [11, 26, 10, 1], [7, 17, 2, 4], [23, 17, 2, 4]);
  box('#1b1b24', [10, 10, 12, 3], [10, 14, 4, 1], [18, 14, 4, 1], [13, 23, 7, 1], [19, 22, 1, 1]); box('#ffffff', [11, 16, 3, 2], [18, 16, 3, 2]); box('#1b1b24', [12, 16, 1, 2], [19, 16, 1, 2]); box('#cc8a5e', [15, 18, 2, 3], [13, 27, 6, 5]);
  return small.getImageData(0, 0, 32, 32).data;
}
async function load(blob, current = () => true) {
  if (blob.type === 'image/svg+xml') {
    const url = URL.createObjectURL(blob), image = new Image();
    try { image.src = url; await image.decode(); return current() ? crop(image) : null; }
    finally { URL.revokeObjectURL(url); }
  }
  const image = await createImageBitmap(blob);
  try { return current() ? crop(image) : null; }
  finally { image.close(); }
}

const play = $('play'), handle = $('handle'), picture = $('picture'), filmButton = $('film'), card = $('card'), copy = $('copy');
const codecNote = 'This browser does not support WebCodecs for saving the film.';
const canEncode = typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';
let data, show;
try {
  const [response, portrait] = await Promise.all([fetch('data.json'), fetch('pic')]);
  if (!response.ok) throw new Error();
  data = await response.json();
  await Promise.all(['820 40px Geist', '900 40px Geist', '500 40px "JetBrains Mono"'].map((f) => document.fonts.load(f)));
  const face = portrait.ok ? await load(await portrait.blob()).catch(nobody) : nobody();
  show = film(canvas, data, face);
  show.frame(0, 1);
} catch (error) {
  show = null;
  note(error.message === 'This browser has no WebGL2.' ? 'This browser does not support WebGL2 for drawing the film.' : 'This browser cannot draw the film.', true);
}

if (show) {
  const verdict = $('verdict');
  verdict.querySelector('b').textContent = `${data.type}, ${data.stars.toFixed(1)} stars`;
  verdict.querySelector('span').textContent = `${short(data.tokens)} tokens in ${data.period}.`;
  handle.value = data.handle;
  for (const control of [play, handle, picture, card, copy]) control.disabled = false;
  filmButton.disabled = !canEncode;
  if (!canEncode) note(codecNote, true);

  let busy = null, playing = false, animation = 0, time = 0, pendingPicture = 0;
  const idle = () => { if (!busy && !playing) show.frame(time, 1); };
  function tick() {
    time = Math.min(sound.currentTime, show.seconds);
    show.frame(time, 1);
    animation = requestAnimationFrame(tick);
  }
  function stop(at) {
    playing = false;
    sound.pause();
    cancelAnimationFrame(animation);
    $('screen').classList.remove('playing');
    play.setAttribute('aria-label', 'Play the film');
    if (at !== undefined) { time = at; sound.currentTime = 0; }
  }
  async function toggle() {
    if (busy) return;
    if (playing) return stop();
    playing = true;
    $('screen').classList.add('playing');
    play.setAttribute('aria-label', 'Pause the film');
    try { await sound.play(); }
    catch (error) {
      if (error.name === 'AbortError') return;
      stop();
      note('The soundtrack could not be played.', true);
      return;
    }
    if (playing) {
      cancelAnimationFrame(animation);
      tick();
    }
  }
  play.onclick = toggle;
  canvas.onclick = toggle;
  sound.onended = () => { if (playing) { stop(CARD_AT); idle(); } };

  handle.oninput = () => {
    const value = handle.value.trim().replace(/^@+/, '');
    data.handle = value ? `@${value}` : '';
    idle();
  };
  async function take(file) {
    if (busy || !file) return;
    const choice = ++pendingPicture;
    if (!file.type.startsWith('image/')) return note('That is not a picture.', true);
    try {
      const face = await load(file, () => choice === pendingPicture);
      if (!face) return;
      show.face(face);
      note(canEncode ? '' : codecNote, !canEncode);
      idle();
    } catch { if (choice === pendingPicture) note('That picture could not be opened.', true); }
  }
  picture.onchange = () => { take(picture.files[0]); picture.value = ''; };
  addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (!busy) document.body.classList.add('drop');
  });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  addEventListener('drop', (e) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    document.body.classList.remove('drop');
    take(e.dataTransfer.files[0]);
  });

  card.onclick = () => {
    if (busy) return;
    stop(CARD_AT);
    show.frame(time);
    canvas.toBlob((blob) => {
      if (!blob) return note('The card could not be saved.', true);
      give(blob, 'boss-review.png');
      note('Saved boss-review.png.');
    }, 'image/png');
  };
  filmButton.onclick = async () => {
    if (busy) return busy.abort();
    stop();
    ++pendingPicture;
    busy = new AbortController();
    const { signal } = busy, bar = filmButton.querySelector('i'), label = filmButton.querySelector('span');
    const locked = [play, card, handle, picture], screen = $('screen');
    locked.forEach((control) => { control.disabled = true; });
    screen.classList.add('exporting');
    label.textContent = '0%, click to stop';
    note('Drawing every frame. Keep this tab in front.');
    try {
      const soundtrack = await fetch('audio/film.aac', { signal });
      if (!soundtrack.ok) throw new Error('The soundtrack could not be loaded.');
      const aac = await soundtrack.arrayBuffer();
      const blob = await save({ canvas, frame: (t) => show.frame(t), seconds: show.seconds, fps: 60, aac, signal, onProgress: (done, all) => {
        const percent = Math.round((done / all) * 100);
        bar.style.width = `${percent}%`;
        label.textContent = `${percent}%, click to stop`;
      } });
      give(blob, 'boss-review.mp4');
      note('Saved boss-review.mp4. Post it.');
    } catch (error) {
      if (error.name === 'AbortError') note('Stopped.');
      else note(error.message === 'This browser does not support H.264 encoding for saving the film.' ? error.message : 'The film could not be saved.', true);
    } finally {
      busy = null;
      bar.style.width = '0';
      label.textContent = 'Save the film';
      locked.forEach((control) => { control.disabled = false; });
      screen.classList.remove('exporting');
      stop(CARD_AT);
      idle();
    }
  };
  copy.onclick = async () => {
    const line = `My AI agents reviewed me: ${data.type}, ${data.stars.toFixed(1)} stars.\n\n${data.lines.at(-1).join('\n')}\n\nGet yours: ${data.command}`;
    try { await navigator.clipboard.writeText(line); note('Copied.'); }
    catch { note('The line could not be copied.', true); }
  };
}
