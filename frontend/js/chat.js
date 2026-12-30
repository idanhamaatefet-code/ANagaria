// Noa: text chat + voice (browser speech recognition feeds the same agent endpoint; realtime voice provider is TBD, T01).
import { api } from "./api.js";
import { announce, esc, toast } from "./ui.js";

const MIC = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const SEND = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>`;
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const RATES = [["0.8", "איטי"], ["1", "רגיל"], ["1.25", "מהיר"], ["1.5", "מהיר מאוד"]];
const loadVoice = () => { try { return { auto: false, rate: "1", ...JSON.parse(localStorage.getItem("noa-voice") || "{}") }; } catch { return { auto: false, rate: "1" }; } };

/**
 * hooks: getConfig() → current view, beforeSend() → Promise (flush pending manual edits),
 * onConfig(view) → apply agent result, reload() → refetch after a failure, suggestions() → [text]
 */
export function createChat(root, hooks) {
  let collapsed = false, conversationId = null, busy = false, listening = false, recog = null, spokenTurn = false, voice = loadVoice();
  const saveVoice = (patch) => { voice = { ...voice, ...patch }; try { localStorage.setItem("noa-voice", JSON.stringify(voice)); } catch { /* this visit only */ } };
  const history = [{ who: "noa", text: "שלום, אני נועה, העוזרת הדיגיטלית. ספרו לי מה אתם צריכים בארון, או שנו אותו ישירות בפאנל. כל שינוי מופיע מיד על הארון." }];

  function render() {
    if (collapsed) {
      root.className = "chat collapsed";
      root.innerHTML = `<button class="icon-btn" data-expand aria-label="פתיחת הצ'אט עם נועה"><span class="avatar" aria-hidden="true">נ</span></button>
        <button class="icon-btn mic" data-mic aria-label="דיבור עם נועה">${MIC}</button>`;
      root.querySelector("[data-expand]").onclick = () => { collapsed = false; render(); };
      root.querySelector("[data-mic]").onclick = () => { collapsed = false; render(); startVoice(); };
      return;
    }
    root.className = "chat";
    root.innerHTML = `<div class="chat-head"><span class="avatar" aria-hidden="true">נ</span>
        <div class="who"><strong>נועה</strong><small>העוזרת הדיגיטלית · AI</small></div>
        <button class="icon-btn" data-collapse aria-label="כיווץ הצ'אט">‹</button></div>
      <div class="voice-set">
        <label class="switch"><input type="checkbox" id="noa-auto" ${voice.auto ? "checked" : ""}> הקראת תשובות</label>
        <label for="noa-rate">מהירות</label><select id="noa-rate">${RATES.map(([v, l]) => `<option value="${v}" ${v === voice.rate ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="msgs" role="log" aria-label="השיחה עם נועה">${history.map((m) => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join("")}
        ${busy ? `<div class="msg noa muted">נועה חושבת…</div>` : ""}</div>
      <div class="suggest" role="group" aria-label="הצעות לנועה"></div>
      ${listening ? `<div class="listening" role="status"><i></i><i></i><i></i> מקשיבה… לחצו שוב לסיום</div>` : ""}
      <form class="composer"><label class="sr-only" for="chat-in">הודעה לנועה</label>
        <input id="chat-in" autocomplete="off" placeholder="כתבו לנועה…" maxlength="2000" ${busy ? "disabled" : ""}>
        <button class="icon-btn mic ${listening ? "on" : ""}" type="button" data-mic aria-pressed="${listening}" aria-label="${listening ? "סיום דיבור" : "דיבור עם נועה"}">${MIC}</button>
        <button class="icon-btn" type="submit" aria-label="שליחה" ${busy ? "disabled" : ""}>${SEND}</button></form>`;
    const msgs = root.querySelector(".msgs");
    msgs.scrollTop = msgs.scrollHeight;
    root.querySelector("[data-collapse]").onclick = () => { collapsed = true; stopVoice(); render(); };
    root.querySelector("[data-mic]").onclick = () => (listening ? stopVoice() : startVoice());
    root.querySelector("#noa-auto").onchange = (e) => { saveVoice({ auto: e.target.checked }); if (!e.target.checked) speechSynthesis?.cancel(); };
    root.querySelector("#noa-rate").onchange = (e) => saveVoice({ rate: e.target.value });
    renderSuggest();
    root.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      const input = root.querySelector("#chat-in");
      if (input.value.trim()) send(input.value.trim());
    };
  }

  function renderSuggest() {
    const box = root.querySelector(".suggest");
    if (!box) return;
    box.innerHTML = hooks.suggestions().map((t) => `<button class="chip" type="button" ${busy ? "disabled" : ""}>${esc(t)}</button>`).join("");
    box.querySelectorAll(".chip").forEach((b) => { b.onclick = () => send(b.textContent); });
  }

  async function send(text, viaVoice = false) {
    if (busy) return;
    spokenTurn = viaVoice;
    history.push({ who: "me", text });
    busy = true;
    render();
    try {
      await hooks.beforeSend();
      const conf = hooks.getConfig();
      const res = await api("/agent/chat", { method: "POST", configId: conf.id,
        body: { config_id: conf.id, message: text, conversation_id: conversationId, selected: hooks.selected() } });
      conversationId = res.conversation_id;
      history.push({ who: "noa", text: res.reply });
      hooks.onConfig(res.config);
      announce(`נועה: ${res.reply}`);
      if (spokenTurn || voice.auto) speak(res.reply);
    } catch (err) {
      const text = err.message || "נועה לא זמינה כרגע. אפשר להמשיך לעצב ידנית.";
      history.push({ who: "err", text });
      announce(text);
      hooks.reload();  // never assume a change happened (or didn't): show the server's state
    } finally {
      busy = false;
      render();
      root.querySelector("#chat-in")?.focus();
    }
  }

  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "he-IL";
    u.rate = Number(voice.rate) || 1;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  function startVoice() {
    if (!Recognition) { toast("הדפדפן לא תומך בזיהוי דיבור. אפשר להקליד לנועה."); return; }
    if (busy) return;
    speechSynthesis?.cancel();
    recog = new Recognition();
    recog.lang = "he-IL";
    recog.interimResults = false;
    let finalText = "";
    recog.onresult = (e) => { finalText = Array.from(e.results).map((r) => r[0].transcript).join(" "); };
    recog.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("אין הרשאה למיקרופון. אפשר להקליד במקום.");
      else if (e.error !== "aborted" && e.error !== "no-speech") toast("הקלטת הקול נכשלה. נסו שוב או הקלידו.");
    };
    recog.onend = () => {
      listening = false;
      render();
      if (finalText.trim()) send(finalText.trim(), true);
    };
    listening = true;
    render();
    recog.start();  // the browser asks for microphone permission on first use
  }

  function stopVoice() { if (recog && listening) recog.stop(); }

  render();
  return { refresh: renderSuggest };
}
