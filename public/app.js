import { SCENARIOS, PHRASES } from "./data.js";
import { startCall } from "./live.js";
import { openMic, wavBase64 } from "./audio.js";
import { dayKey, goalMet, streak } from "./progress.js";

const $ = (id) => document.getElementById(id);
const el = (tag, text = "", cls = "") => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };

const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem("bronca." + k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem("bronca." + k, JSON.stringify(v)); } catch { /* sem armazenamento: segue sem salvar */ } },
};

let password = store.get("password", "");
const prefs = store.get("prefs", { scenario: "cafe", level: "iniciante", voice: "Kore" });
const goals = store.get("goals", { minutes: 10, phrases: 5 });
const days = store.get("days", {});

async function api(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-app-password": encodeURIComponent(password) },
    body: JSON.stringify(body),
  }).catch(() => { throw new Error("Sem conexão com o servidor."); });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    if (res.status === 401) showLogin();
    throw new Error(data?.error || `Servidor respondeu ${res.status}. As funções da Netlify foram publicadas?`);
  }
  return data;
}

/* ---------- login ---------- */
function showLogin() { $("app").hidden = true; $("login").hidden = false; }
function showApp() { $("login").hidden = true; $("app").hidden = false; renderProgress(); }
$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  $("loginError").textContent = "";
  password = $("password").value;
  try { await api("/api/token", { check: true }); store.set("password", password); $("password").value = ""; showApp(); }
  catch (err) { $("loginError").textContent = err.message; }
};
$("logout").onclick = () => { password = ""; store.set("password", ""); showLogin(); };

/* ---------- abas ---------- */
document.querySelectorAll("nav button").forEach((b) => (b.onclick = () => {
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + b.dataset.tab));
  renderProgress();
}));

/* ---------- progresso ---------- */
const today = () => (days[dayKey()] ??= { seconds: 0, phrases: 0, done: false });
function track(seconds, phrases) {
  const d = today();
  d.seconds += seconds; d.phrases += phrases;
  d.done = d.done || goalMet(d, goals);
  store.set("days", days);
}
function goalBar(label, value, target) {
  const box = el("div"), bar = el("div", "", "bar"), fill = el("i");
  fill.style.width = `${target ? Math.min(100, (value / target) * 100) : 100}%`;
  bar.append(fill);
  box.append(el("div", `${label}: ${Math.floor(value)}/${target}`), bar);
  return box;
}
function renderProgress() {
  const d = days[dayKey()] || { seconds: 0, phrases: 0, done: false };
  const n = streak(days);
  $("streakBadge").textContent = `🔥 ${n}`;
  const bars = () => [goalBar("Minutos em ligação", d.seconds / 60, goals.minutes), goalBar("Frases treinadas", d.phrases, goals.phrases)];
  $("goalCard").replaceChildren(el("h3", d.done ? "Meta de hoje batida. Milagre." : "Meta de hoje"), ...bars());
  const all = Object.values(days);
  $("stats").replaceChildren(
    el("p", `Sequência: ${n} ${n === 1 ? "dia" : "dias"}`),
    el("p", `Total em ligação: ${Math.floor(all.reduce((s, x) => s + x.seconds, 0) / 60)} min`),
    el("p", `Tentativas de pronúncia: ${all.reduce((s, x) => s + x.phrases, 0)}`), ...bars());
  $("calendar").replaceChildren(...Array.from({ length: 28 }, (_, i) => {
    const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() - 27 + i);
    const x = days[dayKey(date)];
    const c = el("div", String(date.getDate()), x?.done ? "done" : x && (x.seconds || x.phrases) ? "part" : "");
    c.title = x?.done ? "Meta batida" : x ? "Praticou, sem bater a meta" : "Sem prática";
    return c;
  }));
  $("goalMinutes").value = goals.minutes;
  $("goalPhrases").value = goals.phrases;
}
for (const [id, key, min, max] of [["goalMinutes", "minutes", 1, 120], ["goalPhrases", "phrases", 0, 50]]) {
  $(id).onchange = () => {
    goals[key] = Math.min(max, Math.max(min, Math.round(Number($(id).value)) || min));
    store.set("goals", goals);
    if (goalMet(days[dayKey()], goals)) { today().done = true; store.set("days", days); }
    renderProgress();
  };
}

/* ---------- cenários ---------- */
function renderScenarios() {
  $("scenarios").replaceChildren(...SCENARIOS.map(([id, label]) => {
    const b = el("button", label, prefs.scenario === id ? "active" : "");
    b.type = "button";
    b.setAttribute("aria-pressed", prefs.scenario === id);
    b.onclick = () => { prefs.scenario = id; store.set("prefs", prefs); renderScenarios(); };
    return b;
  }));
  $("custom").hidden = prefs.scenario !== "custom";
}
for (const k of ["level", "voice"]) { $(k).value = prefs[k]; $(k).onchange = () => { prefs[k] = $(k).value; store.set("prefs", prefs); }; }
renderScenarios();

/* ---------- ligação ---------- */
let call = null, dialing = false, cancelled = false, ticker = null, lastTick = 0, elapsed = 0, line = null, wakeLock = null;

function status(text) { $("callStatus").textContent = text; }
function caption(who, text) {
  const box = $("captions");
  if (!line || line.dataset.who !== who) {
    line = el("p", "", who); line.dataset.who = who; box.append(line);
  }
  line.textContent += text;
  box.scrollTop = box.scrollHeight;
}
let live = false; // só conta tempo com a ligação conectada
function tick() {
  const now = Date.now(), delta = (now - lastTick) / 1000;
  lastTick = now;
  if (!live || delta > 5) return; // ignora aba suspensa
  elapsed += delta;
  track(delta, 0);
  $("timer").textContent = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(Math.floor(elapsed % 60)).padStart(2, "0")}`;
}
function closeCall(reason) {
  clearInterval(ticker); live = false; call = null;
  wakeLock?.release().catch(() => {}); wakeLock = null;
  $("callScreen").hidden = true;
  $("callError").textContent = reason || "";
  renderProgress();
}
$("startCall").onclick = async () => {
  if (dialing || call) return;
  const custom = $("custom").value.trim();
  if (prefs.scenario === "custom" && !custom) { $("callError").textContent = "Descreva a cena primeiro."; return; }
  dialing = true; cancelled = false; elapsed = 0; line = null; live = false;
  $("callError").textContent = "";
  $("captions").replaceChildren();
  $("timer").textContent = "00:00";
  $("mute").setAttribute("aria-pressed", "false"); $("mute").textContent = "🎙️";
  $("callTitle").textContent = SCENARIOS.find(([id]) => id === prefs.scenario)?.[1] || "";
  $("callScreen").hidden = false;
  status("Chamando…");
  let failed = "";
  try {
    const session = await startCall({
      getSession: (handle) => api("/api/token", { ...prefs, custom, handle }),
      on: {
        connected: () => { live = true; lastTick = Date.now(); status("Em ligação. Pode falar."); },
        reconnecting: () => { live = false; status("Reconectando…"); },
        speaking: (s) => { $("avatar").classList.toggle("speaking", s); if (live) status(s ? "Dona Bronca falando…" : "Sua vez. Fala!"); },
        caption,
        turnEnd: () => { line = null; },
        end: (reason) => { failed = reason; closeCall(reason); },
      },
    });
    if (cancelled) { session.end(); }
    else if (!failed) {
      call = session;
      ticker = setInterval(tick, 1000);
      wakeLock = await navigator.wakeLock?.request("screen").catch(() => null);
    }
  } catch (err) {
    closeCall(cancelled ? "" : err.message);
  } finally {
    dialing = false;
  }
};
$("hangup").onclick = () => { if (call) call.end(); else { cancelled = true; closeCall(""); } };
$("mute").onclick = () => {
  if (!call) return;
  const muted = $("mute").getAttribute("aria-pressed") !== "true";
  $("mute").setAttribute("aria-pressed", muted); $("mute").textContent = muted ? "🔇" : "🎙️";
  call.setMuted(muted);
};
document.querySelectorAll("[data-say]").forEach((b) => (b.onclick = () => {
  if (!call) return;
  line = null; caption("you", b.textContent); line = null;
  call.say(b.dataset.say);
}));

/* ---------- pronúncia ---------- */
let category = Object.keys(PHRASES)[0], index = 0, phrase = "", rec = null, busy = false;

function setPhrase(text, meaning) {
  phrase = text;
  $("phrase").textContent = text; $("meaning").textContent = meaning;
  $("result").replaceChildren(); $("speakError").textContent = "";
}
const showCurrent = () => setPhrase(...PHRASES[category][index]);
function renderCategories() {
  $("categories").replaceChildren(...Object.keys(PHRASES).map((name) => {
    const b = el("button", name, name === category ? "active" : "");
    b.onclick = () => { if (rec || busy) return; category = name; index = 0; renderCategories(); showCurrent(); };
    return b;
  }));
}
renderCategories(); showCurrent();
$("nextPhrase").onclick = () => { if (rec || busy) return; index = (index + 1) % PHRASES[category].length; showCurrent(); };
$("ownForm").onsubmit = (e) => { e.preventDefault(); const t = $("own").value.trim(); if (t && !rec && !busy) setPhrase(t, "Sua frase"); };
$("listen").onclick = () => {
  // Voz do próprio navegador (referência rápida; a qualidade varia por aparelho).
  if (!window.speechSynthesis) { $("speakError").textContent = "Este navegador não tem leitura em voz alta."; return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(phrase);
  u.lang = "en-US"; u.rate = 0.8;
  u.voice = speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === "en-US") || null;
  speechSynthesis.speak(u);
};

const grade = (n) => (n >= 80 ? "good" : n >= 55 ? "mid" : "bad");
function showResult(r) {
  const card = el("div", "", "card");
  card.append(el("p", `${r.score}/100`, "score " + grade(r.score)), el("p", r.comment),
    el("p", `Ouvi: “${r.heard}”`, "muted"), el("p", `Fale assim: ${r.how}`));
  for (const w of r.words || []) {
    const row = el("div", "", "word"), info = el("div");
    info.append(el("strong", w.word), el("div", w.tip, "muted small"));
    row.append(el("b", String(w.score), grade(w.score)), info);
    card.append(row);
  }
  card.append(el("p", "Nota estimada por IA: use como guia, ela pode errar.", "muted small"));
  $("result").replaceChildren(card);
}
async function stopRecording() {
  const { mic, chunks, timer, target } = rec;
  rec = null;
  clearTimeout(timer); mic.close();
  $("record").classList.remove("recording");
  if (chunks.reduce((n, c) => n + c.length, 0) < 8000) { $("record").textContent = "🎙️ Gravar"; $("speakError").textContent = "Gravação curta demais."; return; }
  busy = true; $("record").disabled = true; $("record").textContent = "Avaliando…";
  try { showResult(await api("/api/pronounce", { phrase: target, audio: wavBase64(chunks) })); track(0, 1); renderProgress(); }
  catch (err) { $("speakError").textContent = err.message; }
  finally { busy = false; $("record").disabled = false; $("record").textContent = "🎙️ Gravar"; }
}
$("record").onclick = async () => {
  if (rec) return stopRecording();
  if (busy) return;
  busy = true;
  $("speakError").textContent = ""; $("result").replaceChildren();
  window.speechSynthesis?.cancel();
  const chunks = [];
  try {
    const mic = await openMic((c) => chunks.push(c));
    rec = { mic, chunks, target: phrase, timer: setTimeout(() => rec && stopRecording(), 15000) };
    $("record").classList.add("recording"); $("record").textContent = "⏹️ Parar";
  } catch (err) { $("speakError").textContent = err.message; }
  finally { busy = false; }
};

if (password) showApp(); else showLogin();
