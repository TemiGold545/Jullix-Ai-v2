const API_BASE = "https://jullix-ai-v2-0-hp3t.onrender.com";
const form = document.getElementById("chatForm");
const input = document.getElementById("messageInput");
const messagesEl = document.getElementById("messages");
const welcome = document.getElementById("welcome");
const sendBtn = document.getElementById("sendBtn");
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("overlay");
const history = [];
let activeTool = "Chat";
let deferredInstall = null;

function setTool(tool) {
  activeTool = tool;
  document.getElementById("currentTool").textContent = tool === "Chat" ? "AI Chat" : tool;
  document.querySelectorAll(".tool").forEach(btn => btn.classList.toggle("active", btn.dataset.tool === tool));
  closeMenu();
  if (tool !== "Chat") {
    addMessage("assistant", `${tool} is part of the JULLIX AI workspace roadmap. This tool is not connected yet. The first release is setting up the core chat experience.`);
  }
}
document.querySelectorAll(".tool").forEach(btn => btn.addEventListener("click", () => setTool(btn.dataset.tool)));
document.getElementById("newChat").addEventListener("click", () => {
  history.length = 0;
  messagesEl.innerHTML = "";
  messagesEl.classList.remove("visible");
  welcome.hidden = false;
  input.value = "";
  setTool("Chat");
});
document.querySelectorAll(".suggestion").forEach(btn => btn.addEventListener("click", () => {
  input.value = btn.dataset.prompt;
  input.focus();
  input.dispatchEvent(new Event("input"));
}));
document.getElementById("menuBtn").addEventListener("click", () => {
  sidebar.classList.add("open"); overlay.classList.add("show");
});
overlay.addEventListener("click", closeMenu);
function closeMenu() { sidebar.classList.remove("open"); overlay.classList.remove("show"); }

function addMessage(role, content, pending = false) {
  welcome.hidden = true;
  messagesEl.classList.add("visible");
  const row = document.createElement("div");
  row.className = `message ${role}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "assistant" ? "J" : "Y";
  const bubble = document.createElement("div");
  bubble.className = "message-content" + (pending ? " pending" : "");
  bubble.textContent = content;
  row.append(avatar, bubble);
  messagesEl.appendChild(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return bubble;
}

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text || sendBtn.disabled) return;
  if (activeTool !== "Chat") setTool("Chat");
  input.value = "";
  input.style.height = "auto";
  history.push({ role: "user", content: text });
  addMessage("user", text);
  sendBtn.disabled = true;
  const pending = addMessage("assistant", "JULLIX is thinking…", true);
  try {
    const response = await fetch(`${API_BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || `Request failed (${response.status})`);
    if (!data.reply) throw new Error("The AI returned an empty response.");
    pending.textContent = data.reply;
    pending.classList.remove("pending");
    history.push({ role: "assistant", content: data.reply });
  } catch (error) {
    pending.textContent = `I couldn't complete that request. ${error.message} Make sure the Python backend is running and an AI provider is configured.`;
    pending.classList.remove("pending");
    history.pop();
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstall = event;
  const button = document.getElementById("installBtn");
  button.hidden = false;
  button.addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    button.hidden = true;
  }, { once: true });
});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
