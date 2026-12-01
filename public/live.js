// Sessão de voz com a Gemini Live API, com reconexão (cada conexão dura poucos minutos).
import { openMic, createPlayer, toBase64 } from "./audio.js";

export async function startCall({ getSession, on }) {
  let ws, mic, handle = "", muted = false, ended = false, ready = false, started = false, retries = 0, swapping = false;
  const player = createPlayer((speaking) => on.speaking(speaking));
  const send = (m) => ready && ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));

  function end(reason) {
    if (ended) return;
    ended = true; ready = false;
    mic?.close(); player.close(); ws?.close();
    on.end(reason);
  }

  async function connect() {
    const { url, setup } = await getSession(handle);
    if (ended) return;
    const sock = new WebSocket(url);
    ws = sock;
    ready = false;
    const timer = setTimeout(() => { if (sock === ws && !ready) sock.close(); }, 15000);
    sock.onopen = () => sock.send(JSON.stringify({ setup }));
    sock.onmessage = async (ev) => {
      const text = typeof ev.data === "string" ? ev.data : await ev.data.text();
      if (sock !== ws || ended) return;
      const msg = JSON.parse(text);
      if (msg.setupComplete) {
        clearTimeout(timer);
        ready = true; swapping = false;
        on.connected();
        if (!started) { started = true; send({ realtimeInput: { text: "(A ligação começou. Atenda agora.)" } }); }
      }
      if (msg.sessionResumptionUpdate?.resumable) handle = msg.sessionResumptionUpdate.newHandle;
      if (msg.goAway) reconnect();
      const c = msg.serverContent;
      if (!c) return;
      if (c.interrupted) player.stop();
      for (const p of c.modelTurn?.parts || []) if (p.inlineData?.data) { retries = 0; player.play(p.inlineData.data); }
      if (c.inputTranscription?.text) on.caption("you", c.inputTranscription.text);
      if (c.outputTranscription?.text) on.caption("teacher", c.outputTranscription.text);
      if (c.turnComplete) on.turnEnd();
    };
    sock.onclose = (ev) => {
      clearTimeout(timer);
      if (sock !== ws || ended) return;
      ready = false;
      if (started && handle && retries < 3) { swapping = false; reconnect(); }
      else end(ev.reason || "A conexão caiu. Confira o limite de uso no Google AI Studio e tente de novo.");
    };
  }

  async function reconnect() {
    if (swapping || ended) return;
    if (!handle) return;
    swapping = true; retries++; ready = false;
    on.reconnecting();
    const old = ws;
    ws = null;
    old?.close();
    try { await connect(); } catch (e) { end(e.message); }
  }

  try {
    mic = await openMic((pcm) => {
      if (!muted) send({ realtimeInput: { audio: { data: toBase64(new Uint8Array(pcm.buffer)), mimeType: "audio/pcm;rate=16000" } } });
    });
    await connect();
  } catch (e) {
    mic?.close(); player.close(); ended = true;
    throw e;
  }

  return {
    end: () => end(""),
    setMuted(v) { muted = v; if (v) send({ realtimeInput: { audioStreamEnd: true } }); },
    say(text) { player.stop(); send({ realtimeInput: { text } }); },
  };
}
