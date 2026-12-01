// Microfone (PCM 16 kHz) e reprodução (PCM 24 kHz).
export function toPcm16k(float32, rate) {
  const ratio = rate / 16000;
  const out = new Int16Array(Math.floor(float32.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio), end = Math.max(start + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += float32[j] || 0;
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

export function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function wavBase64(chunks) {
  const samples = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new ArrayBuffer(44 + samples * 2), v = new DataView(buf);
  const text = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF"); v.setUint32(4, 36 + samples * 2, true); text(8, "WAVE"); text(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, "data"); v.setUint32(40, samples * 2, true);
  let o = 44;
  for (const c of chunks) for (const s of c) { v.setInt16(o, s, true); o += 2; }
  return toBase64(new Uint8Array(buf));
}

const AC = () => window.AudioContext || window.webkitAudioContext;

/** Chame direto de um clique (exigência do iPhone). */
export async function openMic(onChunk) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador não libera o microfone. Use o endereço https no Chrome ou Safari.");
  const ctx = new (AC())();
  ctx.resume();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    await ctx.audioWorklet.addModule("/worklet.js");
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    ctx.close();
    throw new Error(e.name === "NotAllowedError" ? "Libere o microfone nas permissões do navegador." : `Microfone falhou: ${e.message}`);
  }
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "capture");
  node.port.onmessage = (e) => onChunk(toPcm16k(e.data, ctx.sampleRate));
  source.connect(node);
  node.connect(ctx.destination); // o worklet não escreve saída, então não há eco
  return {
    close() {
      node.port.onmessage = null;
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}

export function createPlayer(onState) {
  const ctx = new (AC())();
  ctx.resume();
  let next = 0;
  const playing = new Set();
  return {
    play(b64) {
      const raw = atob(b64);
      const n = raw.length >> 1;
      if (!n) return;
      const buffer = ctx.createBuffer(1, n, 24000), data = buffer.getChannelData(0);
      for (let i = 0; i < n; i++) {
        let s = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
        if (s >= 0x8000) s -= 0x10000;
        data[i] = s / 0x8000;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      next = Math.max(next, ctx.currentTime + 0.05);
      src.start(next);
      next += buffer.duration;
      playing.add(src);
      onState(true);
      src.onended = () => { playing.delete(src); if (!playing.size) onState(false); };
    },
    stop() { playing.forEach((s) => { s.onended = null; s.stop(); }); playing.clear(); next = 0; onState(false); },
    close() { this.stop(); ctx.close(); },
  };
}
