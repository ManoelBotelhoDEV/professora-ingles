import { guard, json } from "../lib/auth.mjs";
import { buildInstruction } from "../lib/persona.mjs";

const VOICES = ["Kore", "Aoede", "Puck", "Charon"];

export default async (req) => {
  const denied = await guard(req);
  if (denied) return denied;

  const body = await req.json().catch(() => ({}));
  if (body.check) return json({ ok: true });

  const model = process.env.GEMINI_LIVE_MODEL || "gemini-3.8-live";
  const setup = {
    model: `models/${model}`,
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES.includes(body.voice) ? body.voice : "Kore" } } },
    },
    systemInstruction: { parts: [{ text: buildInstruction(body) }] },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    contextWindowCompression: { slidingWindow: {} },
    sessionResumption: typeof body.handle === "string" && body.handle ? { handle: body.handle } : {},
  };

  const now = Date.now();
  let lastError = "";
  // A documentação do Google cita v1alpha e v1beta para tokens temporários: tenta as duas.
  for (const version of ["v1alpha", "v1beta"]) {
    const res = await fetch(`https://generativelanguage.googleapis.com/${version}/auth_tokens`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60_000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60_000).toISOString(),
        bidiGenerateContentSetup: setup, // trava modelo e instruções dentro do token
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.name) {
      const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${version}.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(data.name)}`;
      return json({ url, setup });
    }
    lastError = data.error?.message || `HTTP ${res.status}`;
  }
  return json({ error: `O Google recusou o pedido: ${lastError}` }, 502);
};

export const config = { path: "/api/token" };
