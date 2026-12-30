const videoScale = 60000;
const audioScale = 48000;
const aacSamples = 1024;

function readAac(aac, duration) {
  const bytes = new Uint8Array(aac);
  const samples = [];
  let config;
  let size = 0;
  for (let pos = 0; pos < bytes.length && samples.length * aacSamples < duration;) {
    const a = bytes[pos + 2], b = bytes[pos + 3];
    const profile = (a >> 6) + 1, rate = (a >> 2) & 15;
    const channels = ((a & 1) << 2) | (b >> 6);
    const header = bytes[pos + 1] & 1 ? 7 : 9;
    const length = ((b & 3) << 11) | (bytes[pos + 4] << 3) | (bytes[pos + 5] >> 5);
    if (pos + 7 > bytes.length || bytes[pos] !== 255 || (bytes[pos + 1] & 246) !== 240 ||
        profile !== 2 || rate !== 3 || channels !== 2 || (bytes[pos + 6] & 3) ||
        length <= header || pos + length > bytes.length) {
      throw new Error('The soundtrack is not a valid 48 kHz stereo AAC-LC file.');
    }
    config ??= Uint8Array.of((profile << 3) | (rate >> 1), ((rate & 1) << 7) | (channels << 3));
    samples.push(bytes.subarray(pos + header, pos + length));
    size += length - header;
    pos += length;
  }
  if (!samples.length) throw new Error('The soundtrack is empty.');
  return { samples, config, size };
}

class Boxes {
  bytes = new Uint8Array(4096);
  view = new DataView(this.bytes.buffer);
  end = 0;

  reserve(n) {
    const start = this.end;
    this.end += n;
    if (this.end > this.bytes.length) {
      const bytes = new Uint8Array(Math.max(this.end, this.bytes.length * 2));
      bytes.set(this.bytes);
      this.bytes = bytes;
      this.view = new DataView(bytes.buffer);
    }
    return start;
  }

  u8(n) { const p = this.reserve(1); this.view.setUint8(p, n); }
  u16(n) { const p = this.reserve(2); this.view.setUint16(p, n); }
  u32(n) { const p = this.reserve(4); this.view.setUint32(p, n); }
  u64(n) { const p = this.reserve(8); this.view.setBigUint64(p, BigInt(n)); }
  text(s) { for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i)); }
  data(bytes) { const p = this.reserve(bytes.length); this.bytes.set(bytes, p); }

  box(type, body) {
    const start = this.reserve(4);
    this.text(type);
    body();
    this.view.setUint32(start, this.end - start);
  }

  full(type, flags, body) {
    this.box(type, () => { this.u32(flags); body(); });
  }
}

function mux(width, height, count, ticks, avc, fullRange, video, audio) {
  const b = new Boxes();
  const box = b.box.bind(b), full = b.full.bind(b);
  const { samples: sound } = audio;
  const duration = ticks(count);
  const soundDuration = Math.min(duration, sound.length * aacSamples * videoScale / audioScale);
  const videoChunks = [], audioChunks = [];
  const payload = [];
  let size = 0, v = 0, a = 0;
  const slice = i => Math.floor(ticks(i) * 2 / videoScale);
  const soundSlice = i => Math.floor(i * aacSamples * 2 / audioScale);
  while (v < count || a < sound.length) {
    const group = Math.min(v < count ? slice(v) : Infinity, a < sound.length ? soundSlice(a) : Infinity);
    if (v < count && slice(v) === group) {
      const chunk = { offset: size, count: 0 };
      do {
        const bytes = video[v++].bytes;
        payload.push(bytes);
        size += bytes.length;
        chunk.count++;
      } while (v < count && slice(v) === group);
      videoChunks.push(chunk);
    }
    if (a < sound.length && soundSlice(a) === group) {
      const chunk = { offset: size, count: 0 };
      do {
        const bytes = sound[a++];
        payload.push(bytes);
        size += bytes.length;
        chunk.count++;
      } while (a < sound.length && soundSlice(a) === group);
      audioChunks.push(chunk);
    }
  }
  const offsetTables = [];
  let delay = 0, keys = 0;
  for (let i = 0; i < count; i++) {
    delay = Math.max(delay, ticks(i) - ticks(video[i].index));
    if (video[i].key) keys++;
  }

  function matrix() {
    for (const n of [65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824]) b.u32(n);
  }

  function runs(type, length, get) {
    full(type, 0, () => {
      const entries = b.reserve(4);
      let n = 0;
      for (let i = 0; i < length;) {
        const value = get(i);
        const start = i++;
        while (i < length && get(i) === value) i++;
        b.u32(i - start); b.u32(value);
        n++;
      }
      b.view.setUint32(entries, n);
    });
  }

  function avc1() {
    box('avc1', () => {
      b.reserve(6); b.u16(1); b.reserve(16);
      b.u16(width); b.u16(height);
      b.u32(72 << 16); b.u32(72 << 16); b.u32(0); b.u16(1);
      b.reserve(32); b.u16(24); b.u16(65535);
      box('avcC', () => b.data(avc));
      box('colr', () => {
        b.text('nclx'); b.u16(1); b.u16(1); b.u16(1); b.u8(fullRange ? 128 : 0);
      });
    });
  }

  function mp4a() {
    box('mp4a', () => {
      b.reserve(6); b.u16(1); b.reserve(8);
      b.u16(2); b.u16(16); b.u32(0); b.u32(audioScale * 65536);
      full('esds', 0, () => {
        b.u8(3); b.u8(25); b.u16(2); b.u8(0);
        b.u8(4); b.u8(17); b.u8(64); b.u8(21); b.reserve(3);
        b.u32(0); b.u32(Math.round(audio.size * 8 * audioScale / (sound.length * aacSamples)));
        b.u8(5); b.u8(2); b.data(audio.config);
        b.u8(6); b.u8(1); b.u8(2);
      });
    });
  }

  function track(picture) {
    const id = picture ? 1 : 2;
    const span = picture ? duration : soundDuration;
    const samples = picture ? video : sound;
    const chunks = picture ? videoChunks : audioChunks;
    box('trak', () => {
      full('tkhd', 7, () => {
        b.reserve(8); b.u32(id); b.u32(0); b.u32(span); b.reserve(12);
        b.u16(picture ? 0 : 256); b.u16(0); matrix();
        b.u32(picture ? width * 65536 : 0); b.u32(picture ? height * 65536 : 0);
      });
      // An edit absorbs the composition delay so ctts can stay unsigned and playback starts at zero.
      if (picture ? delay : span < sound.length * aacSamples * videoScale / audioScale) {
        box('edts', () => full('elst', 0, () => {
          b.u32(1); b.u32(span); b.u32(picture ? delay : 0); b.u32(65536);
        }));
      }
      box('mdia', () => {
        full('mdhd', 0, () => {
          b.reserve(8); b.u32(picture ? videoScale : audioScale);
          b.u32(picture ? duration : sound.length * aacSamples); b.u16(21956); b.u16(0);
        });
        full('hdlr', 0, () => {
          b.u32(0); b.text(picture ? 'vide' : 'soun'); b.reserve(12);
          b.text(picture ? 'Video\0' : 'Audio\0');
        });
        box('minf', () => {
          if (picture) full('vmhd', 1, () => b.reserve(8));
          else full('smhd', 0, () => b.reserve(4));
          box('dinf', () => full('dref', 0, () => { b.u32(1); full('url ', 1, () => {}); }));
          box('stbl', () => {
            full('stsd', 0, () => { b.u32(1); if (picture) avc1(); else mp4a(); });
            runs('stts', samples.length, picture ? i => ticks(i + 1) - ticks(i) : () => aacSamples);
            if (picture && delay) runs('ctts', count, i => ticks(video[i].index) - ticks(i) + delay);
            if (picture) full('stss', 0, () => {
              b.u32(keys);
              for (let i = 0; i < count; i++) if (video[i].key) b.u32(i + 1);
            });
            full('stsz', 0, () => {
              b.u32(0); b.u32(samples.length);
              for (const sample of samples) b.u32(picture ? sample.bytes.length : sample.length);
            });
            full('stsc', 0, () => {
              const entries = b.reserve(4);
              let n = 0;
              for (let i = 0; i < chunks.length; i++) {
                if (chunks[i].count === chunks[i - 1]?.count) continue;
                b.u32(i + 1); b.u32(chunks[i].count); b.u32(1);
                n++;
              }
              b.view.setUint32(entries, n);
            });
            full('co64', 0, () => {
              b.u32(chunks.length);
              offsetTables.push({ start: b.reserve(8 * chunks.length), chunks });
            });
          });
        });
      });
    });
  }

  box('ftyp', () => { b.text('isom'); b.u32(512); b.text('isomiso2avc1mp41'); });
  box('moov', () => {
    full('mvhd', 0, () => {
      b.reserve(8); b.u32(videoScale); b.u32(duration); b.u32(65536); b.u16(256);
      b.reserve(10); matrix(); b.reserve(24); b.u32(3);
    });
    track(true); track(false);
  });
  if (size + 8 <= 0xffffffff) {
    b.u32(size + 8); b.text('mdat');
  } else {
    b.u32(1); b.text('mdat'); b.u64(size + 16);
  }
  for (const { start, chunks } of offsetTables) {
    for (let i = 0; i < chunks.length; i++) {
      b.view.setBigUint64(start + i * 8, BigInt(b.end + chunks[i].offset));
    }
  }
  return new Blob([b.bytes.subarray(0, b.end), ...payload], { type: 'video/mp4' });
}

async function codecConfig(Encoder, width, height, fps, check) {
  const unsupported = () => new Error('This browser does not support H.264 encoding for saving the film.');
  if (!Encoder || !globalThis.VideoFrame) throw new Error('This browser does not support WebCodecs for saving the film.');
  for (const codec of ['avc1.64002a', 'avc1.4d002a', 'avc1.42e02a']) {
    for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
      const config = {
        codec, width, height, framerate: fps, bitrate: 24_000_000, bitrateMode: 'variable',
        latencyMode: 'quality', hardwareAcceleration, avc: { format: 'avc' }
      };
      const result = await Encoder.isConfigSupported(config).catch(() => null);
      check();
      if (result?.supported) return config;
    }
  }
  throw unsupported();
}

export async function save({ canvas, frame, seconds, fps = 60, aac, onProgress, signal }) {
  const count = Math.round(seconds * fps);
  const ticks = i => Math.round(i * videoScale / fps);
  const micros = i => Math.round(i * 1000000 / fps);
  const { width, height } = canvas;
  let encoder, avc, fullRange, failure, reject;
  const stopped = new Promise((_, fail) => { reject = fail; });
  const stop = error => { failure = error; reject(error); };
  const abort = () => stop(signal.reason ?? new DOMException('Export cancelled.', 'AbortError'));
  const check = () => { if (failure !== undefined) throw failure; };
  const yieldPage = () => new Promise(resolve => setTimeout(resolve, 0));

  signal?.addEventListener('abort', abort, { once: true });
  try {
    return await Promise.race([stopped, (async () => {
      if (signal?.aborted) abort();
      check();
      if (!Number.isSafeInteger(count) || count < 1 || !(fps > 0 && fps <= videoScale) ||
          ticks(count) > 0xffffffff) throw new Error('Choose a valid film length and frame rate.');
      const Encoder = globalThis.VideoEncoder;
      const config = await codecConfig(Encoder, width, height, fps, check);
      const audio = readAac(aac, ticks(count) * audioScale / videoScale);
      const video = [];
      encoder = new Encoder({
        error: stop,
        output(chunk, metadata) {
          if (!avc && metadata.decoderConfig?.description) {
            const { description, colorSpace } = metadata.decoderConfig;
            avc = ArrayBuffer.isView(description)
              ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
              : new Uint8Array(description);
            fullRange = colorSpace?.fullRange;
          }
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          // WebCodecs outputs decode order. The input timestamps identify display order.
          video.push({ bytes, index: Math.round(chunk.timestamp * fps / 1000000), key: chunk.type === 'key' });
        }
      });
      encoder.configure(config);
      const keyInterval = Math.round(2 * fps) || 1;
      onProgress?.(0, count);
      for (let i = 0; i < count; i++) {
        check();
        while (encoder.encodeQueueSize > 8) { await yieldPage(); check(); }
        frame(i / fps);
        check();
        const timestamp = micros(i);
        const picture = new VideoFrame(canvas, { timestamp, duration: micros(i + 1) - timestamp, alpha: 'discard' });
        try { encoder.encode(picture, { keyFrame: i % keyInterval === 0 }); }
        finally { picture.close(); }
        if ((i + 1) % 8 === 0 && i + 1 < count) {
          onProgress?.(i + 1, count);
          await yieldPage();
        }
      }
      check();
      await encoder.flush();
      check();
      if (!avc?.length || video.length !== count || !video[0]?.key) {
        throw new Error('The browser could not finish encoding the film.');
      }
      const blob = mux(width, height, count, ticks, avc, fullRange, video, audio);
      onProgress?.(count, count);
      check();
      return blob;
    })()]);
  } finally {
    signal?.removeEventListener('abort', abort);
    if (encoder && encoder.state !== 'closed') encoder.close();
  }
}
