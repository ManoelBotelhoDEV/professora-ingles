import { createHash, timingSafeEqual } from "node:crypto";

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const hash = (s) => createHash("sha256").update(s).digest();

/** Retorna uma Response de erro, ou null se o pedido puder continuar. */
export async function guard(req) {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const { APP_PASSWORD, GEMINI_API_KEY } = process.env;
  if (!APP_PASSWORD || !GEMINI_API_KEY) {
    return json({ error: "Faltam as variáveis APP_PASSWORD e GEMINI_API_KEY na Netlify. Depois de criar, faça um novo deploy." }, 500);
  }
  let sent = "";
  try {
    sent = decodeURIComponent(req.headers.get("x-app-password") || "");
  } catch { /* cabeçalho inválido = senha errada */ }
  if (!timingSafeEqual(hash(sent), hash(APP_PASSWORD))) {
    await new Promise((r) => setTimeout(r, 1200)); // atrasa tentativas de adivinhação
    return json({ error: "Senha errada." }, 401);
  }
  return null;
}
