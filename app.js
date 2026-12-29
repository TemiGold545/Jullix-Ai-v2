"use strict";

// ==========================================
// JULLIX AI 3.0 - MAIN JAVASCRIPT
// ==========================================

const API_BASE = "https://jullix-ai-v2-0.onrender.com";
const STORAGE_KEY = "jullix_conversations_v1";
const TOKEN_KEY = "jullix_access_token";
const USER_KEY = "jullix_user";

const $ = id => document.getElementById(id);

const form = $("chatForm");
const input = $("messageInput");
const messagesEl = $("messages");
const welcome = $("welcome");
const sendBtn = $("sendBtn");
const sidebar = $("sidebar");
const overlay = $("overlay");
const chatHistoryEl = $("chatHistory");
const fileInput = $("fileInput");
const attachmentPreview = $("attachmentPreview");

let history = [];
let activeConversationId = null;
let selectedFiles = [];
let deferredInstall = null;

const ALLOWED_EXTENSIONS = [
  "png", "jpg", "jpeg", "webp", "pdf", "docx", "txt"
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;

// ==========================================
// HELPERS
// ==========================================

function makeId() {
  return crypto.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function safeString(value) {
  return typeof value === "string" ? value : "";
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || "null");
  } catch {
    return null;
  }
}

function setAccount(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  updateAccountButton();
}

function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  updateAccountButton();
  alert("You have been logged out. Guest mode is available.");
}

async function deleteMyAccount() {
  if (!getToken()) {
    alert("Please log in before requesting account deletion.");
    return;
  }

  const password = prompt("For security, enter your JULLIX account password. It will only be sent to verify this deletion request.");
  if (password === null) return;
  if (!password) {
    alert("A password is required to verify account deletion.");
    return;
  }

  const confirmation = prompt("This permanently deletes your JULLIX account and saved cloud conversations. Type DELETE to continue.");
  if (confirmation !== "DELETE") {
    alert("Account deletion cancelled.");
    return;
  }

  const button = $("deleteAccountBtn");
  if (button) button.disabled = true;
  try {
    await apiRequest("/api/auth/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });

    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(STORAGE_KEY);
    history = [];
    activeConversationId = null;
    if (messagesEl) messagesEl.replaceChildren();
    if (welcome) welcome.hidden = false;
    renderConversationList();
    updateAccountButton();
    alert("Your JULLIX account and saved cloud conversations have been deleted.");
  } catch (error) {
    alert("Account deletion failed: " + error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

async function readResponse(response) {
  const raw = await response.text();
  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { detail: raw || "Invalid server response." };
  }

  if (!response.ok) {
    const detail = data.detail || data.message || data.error;
    throw new Error(
      typeof detail === "string"
        ? detail
        : JSON.stringify(detail || `Request failed (${response.status}).`)
    );
  }

  return data;
}

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  return readResponse(response);
}

// ==========================================
// LOCAL CONVERSATIONS
// ==========================================

function getSavedConversations() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveCurrentConversation() {
  if (!history.length) return;

  const conversations = getSavedConversations();
  let conversation = conversations.find(item => item.id === activeConversationId);

  if (!conversation) {
    activeConversationId = makeId();
    conversation = {
      id: activeConversationId,
      serverId: null,
      title: "New Chat",
      messages: [],
      updatedAt: Date.now()
    };
    conversations.unshift(conversation);
  }

  conversation.messages = history.map(message => ({
    role: message.role,
    content: safeString(message.content)
  }));

  const firstMessage = history.find(message => message.role === "user");
  if (firstMessage) {
    conversation.title =
      firstMessage.content.slice(0, 38) +
      (firstMessage.content.length > 38 ? "..." : "");
  }

  conversation.updatedAt = Date.now();
  conversations.sort((a, b) => b.updatedAt - a.updatedAt);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  renderConversationList();

  if (getToken()) {
    syncConversation(conversation).catch(error => {
      console.warn("Conversation sync:", error.message);
    });
  }
}

const conversationSyncQueues = new Map();

function syncConversation(conversation) {
  if (!getToken() || !conversation) return Promise.resolve();

  const localId = conversation.id;
  const previous = conversationSyncQueues.get(localId) || Promise.resolve();

  const next = previous.catch(() => {}).then(async () => {
    if (!getToken()) return;
    const latest = getSavedConversations().find(item => item.id === localId);
    if (!latest) return;

    const payload = {
      title: latest.title || "New Chat",
      messages: Array.isArray(latest.messages) ? latest.messages : []
    };

    let result;
    if (latest.serverId) {
      result = await apiRequest(
        `/api/conversations/${encodeURIComponent(latest.serverId)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
    } else {
      result = await apiRequest("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    }

    const saved = result.conversation || result;
    if (saved.id) {
      latest.serverId = saved.id;
      conversation.serverId = saved.id;
      const conversations = getSavedConversations();
      const index = conversations.findIndex(item => item.id === localId);
      if (index !== -1) {
        conversations[index].serverId = saved.id;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
      }
    }
  });

  conversationSyncQueues.set(localId, next);
  next.finally(() => {
    if (conversationSyncQueues.get(localId) === next) {
      conversationSyncQueues.delete(localId);
    }
  }).catch(() => {});
  return next;
}

async function loadCloudConversations() {
  if (!getToken()) return;
  const result = await apiRequest("/api/conversations");
  const cloudItems = Array.isArray(result) ? result : result.conversations || [];
  const localItems = getSavedConversations();

  for (const item of cloudItems) {
    const existing = localItems.find(
      chat => chat.serverId === item.id || chat.id === item.id
    );
    const cloudMessages = Array.isArray(item.messages) ? item.messages : [];
    const keepLocalMessages =
      existing &&
      Array.isArray(existing.messages) &&
      existing.messages.length > 0 &&
      cloudMessages.length === 0;

    const mapped = {
      id: existing?.id || item.id,
      serverId: item.id,
      title: item.title || existing?.title || "New Chat",
      messages: keepLocalMessages ? existing.messages : cloudMessages,
      updatedAt: item.updated_at
        ? new Date(item.updated_at).getTime()
        : (existing?.updatedAt || Date.now())
    };

    if (existing) Object.assign(existing, mapped);
    else localItems.push(mapped);
  }

  localItems.sort((a, b) => b.updatedAt - a.updatedAt);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(localItems));
  renderConversationList();
}

function renderConversationList() {
  if (!chatHistoryEl) return;
  chatHistoryEl.replaceChildren();
  const conversations = getSavedConversations();

  if (!conversations.length) {
    const empty = document.createElement("p");
    empty.className = "history-empty";
    empty.textContent = "Your conversations will appear here.";
    chatHistoryEl.appendChild(empty);
    return;
  }

  conversations.forEach(conversation => {
    const item = document.createElement("div");
    item.className = "history-item";

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "history-open";
    openButton.textContent = conversation.title || "New Chat";
    if (conversation.id === activeConversationId) openButton.classList.add("active");
    openButton.addEventListener("click", () => openConversation(conversation.id));

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "history-delete";
    deleteButton.textContent = "×";
    deleteButton.title = "Delete conversation";
    deleteButton.addEventListener("click", () => deleteConversation(conversation.id));

    item.append(openButton, deleteButton);
    chatHistoryEl.appendChild(item);
  });
}

function openConversation(id) {
  const conversation = getSavedConversations().find(item => item.id === id);
  if (!conversation) return;

  activeConversationId = conversation.id;
  history = Array.isArray(conversation.messages)
    ? conversation.messages.map(message => ({
        role: message.role,
        content: safeString(message.content)
      }))
    : [];

  clearSelectedFiles();
  messagesEl.replaceChildren();
  history.forEach(message => addMessage(message.role, message.content));
  welcome.hidden = history.length > 0;
  messagesEl.classList.toggle("visible", history.length > 0);
  renderConversationList();
  closeMenu();
}

async function deleteConversation(id) {
  const conversation = getSavedConversations().find(item => item.id === id);
  if (!conversation) return;

  if (conversation.serverId && getToken()) {
    try {
      await apiRequest(
        `/api/conversations/${encodeURIComponent(conversation.serverId)}`,
        { method: "DELETE" }
      );
    } catch (error) {
      alert("Could not delete the saved online conversation: " + error.message);
      return;
    }
  }

  const remaining = getSavedConversations().filter(item => item.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  if (activeConversationId === id) startNewChat();
  else renderConversationList();
}

function startNewChat() {
  history = [];
  activeConversationId = null;
  messagesEl.replaceChildren();
  messagesEl.classList.remove("visible");
  welcome.hidden = false;
  input.value = "";
  input.style.height = "auto";
  clearSelectedFiles();
  renderConversationList();
}

const newChatButton = $("newChat");
if (newChatButton) {
  newChatButton.type = "button";
  newChatButton.addEventListener("click", startNewChat);
}

// ==========================================
// MESSAGE DISPLAY
// ==========================================

function addMessage(role, content, pending = false) {
  if (welcome) welcome.hidden = true;
  messagesEl?.classList.add("visible");

  const row = document.createElement("div");
  row.className = `message ${role}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "assistant" ? "J" : "Y";

  const bubble = document.createElement("div");
  bubble.className = "message-content" + (pending ? " pending" : "");
  bubble.textContent = safeString(content);
  row.append(avatar, bubble);
  messagesEl.appendChild(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return bubble;
}

// ==========================================
// IMAGE GENERATION
// ==========================================

function extractImagePrompt(text) {
  const cleaned = safeString(text)
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/, "")
    .trim();
  if (!cleaned) return null;

  const imageWords =
    "(?:image|images|picture|pictures|photo|photos|photograph|photographs|illustration|illustrations|artwork|drawing|drawings|painting|paintings|poster|posters|logo|logos|graphic|graphics|portrait|portraits|wallpaper|wallpapers|visual|banner|icon|thumbnail|avatar)";
  const actions =
    "(?:generate|create|make|draw|design|render|illustrate|paint|sketch|visualize|visualise|depict|produce|craft)";
  const subject = "(.+?)";

  const patterns = [
    new RegExp(`^(?:please\\s+)?${actions}\\s+(?:me\\s+)?(?:an?\\s+)?${imageWords}\\s+(?:of|showing|featuring|about|with)\\s+${subject}$`, "i"),
    new RegExp(`^(?:please\\s+)?${actions}\\s+(?:me\\s+)?(?:an?\\s+)?${subject}\\s+${imageWords}$`, "i"),
    new RegExp(`^(?:please\\s+)?${actions}\\s+(?:me\\s+)?(?:an?\\s+)?${imageWords}\\s+${subject}$`, "i"),
    new RegExp(`^(?:can|could|would)\\s+you\\s+(?:please\\s+)?${actions}\\s+(?:me\\s+)?(?:an?\\s+)?${imageWords}\\s+(?:of\\s+)?${subject}$`, "i"),
    new RegExp(`^(?:i\\s+)?(?:want|need|would like|wish)\\s+(?:you\\s+to\\s+)?(?:please\\s+)?${actions}\\s+(?:me\\s+)?(?:an?\\s+)?${imageWords}\\s+(?:of\\s+)?${subject}$`, "i"),
    new RegExp(`^(?:i\\s+)?(?:want|need|would like|wish)\\s+(?:to\\s+see\\s+)?(?:an?\\s+)?${imageWords}\\s+(?:of|showing|featuring|about)\\s+${subject}$`, "i"),
    new RegExp(`^(?:please\\s+)?(?:show|display|produce)\\s+(?:me\\s+)?(?:an?\\s+)?${imageWords}\\s+(?:of|showing|featuring)\\s+${subject}$`, "i"),
    new RegExp(`^(?:please\\s+)?(?:visualize|visualise|depict|sketch)\\s+${subject}$`, "i"),
    new RegExp(`^(?:i would love|i'd love|i would like|i'd like)\\s+to see\\s+(?:an?\\s+)?${imageWords}\\s+(?:of\\s+)?${subject}$`, "i")
  ];

  for (const pattern of patterns) {
    const match = cleaned.match(pattern);
    if (match && match[1]) {
      const prompt = match[1]
        .trim()
        .replace(/^(?:of|about|showing|featuring|with)\s+/i, "")
        .replace(/\s+please$/i, "")
        .trim();
      if (prompt.length >= 2) return prompt;
    }
  }
  return null;
}

async function requestGeneratedImage(prompt) {
  return apiRequest("/api/generate-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt })
  });
}

function showGeneratedImage(bubble, imageData, prompt) {
  if (!imageData) throw new Error("No image was returned.");

  const image = document.createElement("img");
  image.className = "generated-image";
  image.alt = prompt || "Generated image";
  image.loading = "lazy";
  image.src = imageData.startsWith("data:")
    ? imageData
    : `data:image/png;base64,${imageData}`;

  const caption = document.createElement("p");
  caption.className = "generated-image-caption";
  caption.textContent = "Here is your generated image:";

  const download = document.createElement("a");
  download.href = image.src;
  download.download = "jullix-generated-image.png";
  download.textContent = "↓ Download Image";
  download.className = "generated-image-download";

  bubble.replaceChildren(caption, image, download);
  bubble.classList.remove("pending");
}

// ==========================================
// GENERATED FILES AND DOWNLOADS
// ==========================================

function detectRequestedFileFormat(text) {
  const value = safeString(text).toLowerCase();
  const asksForFile =
    /\b(create|make|generate|prepare|export|package|zip|download|send me|give me)\b/.test(value);
  if (!asksForFile) return null;

  if (/\b(zip|archive|package.*files)\b/.test(value)) return "zip";
  if (/\b(pdf)\b/.test(value)) return "pdf";
  if (/\b(word|docx|word document)\b/.test(value)) return "docx";
  if (/\b(excel|spreadsheet|xlsx)\b/.test(value)) return "xlsx";
  if (/\b(powerpoint|presentation|pptx|slides)\b/.test(value)) return "pptx";
  if (/\b(csv)\b/.test(value)) return "csv";
  if (/\b(json)\b/.test(value)) return "json";
  if (/\b(html)\b/.test(value)) return "html";
  if (/\b(css)\b/.test(value)) return "css";
  if (/\b(javascript|\.js\b)/.test(value)) return "js";
  if (/\b(python|\.py\b)/.test(value)) return "py";
  if (/\b(markdown|\.md\b)/.test(value)) return "md";
  if (/\b(text file|txt file)\b/.test(value)) return "txt";
  return null;
}

function getRequestedFileName(userText, format) {
  const named = safeString(userText).match(
    /(?:named|called|titled)\s+["']?([^"'\n,.!?]+)["']?/i
  );
  const raw = (named?.[1] || "jullix-created-file")
    .trim()
    .replace(/\.[a-z0-9]{1,6}$/i, "");
  const safe = raw.replace(/[^a-z0-9_-]/gi, "-").replace(/-+/g, "-").slice(0, 60);
  return safe || `jullix-created-file`;
}

async function createAndShowDownload(bubble, format, userText) {
  const safeBase = getRequestedFileName(userText, format);
  const response = await fetch(`${API_BASE}/api/files/create`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {})
    },
    body: JSON.stringify({
      format,
      filename: safeBase,
      prompt: userText,
      content: "",
      files: []
    })
  });

  if (!response.ok) {
    await readResponse(response);
    throw new Error("JULLIX could not prepare the requested file.");
  }

  const blob = await response.blob();
  if (!blob.size) throw new Error("The server returned an empty file.");

  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : `${safeBase}.${format}`;
  const url = URL.createObjectURL(blob);

  const wrapper = document.createElement("div");
  wrapper.className = "generated-file-download";

  const label = document.createElement("p");
  label.textContent = `Your ${format.toUpperCase()} file is ready: ${filename}`;

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.textContent = `↓ Download ${filename}`;
  link.className = "generated-image-download";

  wrapper.append(label, link);
  bubble.replaceChildren(wrapper);
  bubble.classList.remove("pending");

  return `Your ${format.toUpperCase()} file is ready: ${filename}`;
}

// ==========================================
// FILE ATTACHMENTS
// ==========================================

function renderSelectedFiles() {
  if (!attachmentPreview) return;
  attachmentPreview.replaceChildren();
  attachmentPreview.hidden = selectedFiles.length === 0;

  selectedFiles.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "attachment-item";
    const info = document.createElement("span");
    info.className = "attachment-info";
    info.textContent = `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.className = "attachment-remove";
    remove.addEventListener("click", () => {
      selectedFiles.splice(index, 1);
      renderSelectedFiles();
    });

    item.append(info, remove);
    attachmentPreview.appendChild(item);
  });
}

function clearSelectedFiles() {
  selectedFiles = [];
  if (fileInput) fileInput.value = "";
  renderSelectedFiles();
}

if (fileInput) {
  fileInput.addEventListener("change", () => {
    for (const file of Array.from(fileInput.files || [])) {
      const extension = file.name.split(".").pop().toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        alert("Unsupported file type: " + file.name);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        alert(file.name + " exceeds the 10 MB limit.");
        continue;
      }
      if (selectedFiles.length >= MAX_FILES) {
        alert("You can attach a maximum of 5 files.");
        break;
      }
      const duplicate = selectedFiles.some(
        item => item.name === file.name && item.size === file.size
      );
      if (!duplicate) selectedFiles.push(file);
    }
    renderSelectedFiles();
    fileInput.value = "";
  });
}

// ==========================================
// SEND CHAT MESSAGE
// ==========================================

if (input) {
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  });

  input.addEventListener("keydown", event => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      if (form && !sendBtn?.disabled) {
        if (sendBtn) form.requestSubmit(sendBtn);
        else form.requestSubmit();
      }
    }
  });
}

if (form) {
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const text = input.value.trim();
    const filesToSend = [...selectedFiles];

    if (sendBtn?.disabled || (!text && !filesToSend.length)) return;
    if (!text) {
      alert("Please type a question about your attached files.");
      return;
    }

    input.value = "";
    input.style.height = "auto";
    history.push({ role: "user", content: text });
    addMessage("user", text);
    saveCurrentConversation();

    if (sendBtn) sendBtn.disabled = true;

    const requestedFormat = filesToSend.length ? null : detectRequestedFileFormat(text);
    const pending = addMessage(
      "assistant",
      requestedFormat
        ? "JULLIX is preparing your downloadable file..."
        : filesToSend.length
          ? "JULLIX is reading your files..."
          : "JULLIX is thinking...",
      true
    );

    try {
      const imagePrompt = filesToSend.length ? null : extractImagePrompt(text);
      let assistantReply;

      if (imagePrompt) {
        pending.textContent = "JULLIX is creating your image...";
        const result = await requestGeneratedImage(imagePrompt);
        if (!result.image_data) {
          throw new Error(result.detail || "Image generation failed.");
        }
        showGeneratedImage(pending, result.image_data, imagePrompt);
        assistantReply = `[Image generated: ${imagePrompt}]`;

      } else if (requestedFormat) {
        // Do not ask chat AI first: the file endpoint generates the real file body
        // from the original prompt and returns the finished download.
        assistantReply = await createAndShowDownload(
          pending, requestedFormat, text
        );

      } else {
        let response;
        if (filesToSend.length) {
          const data = new FormData();
          data.append("messages", JSON.stringify({ messages: history }));
          filesToSend.forEach(file => data.append("files", file, file.name));

          response = await fetch(`${API_BASE}/api/chat`, {
            method: "POST",
            headers: getToken()
              ? { Authorization: `Bearer ${getToken()}` }
              : {},
            body: data
          });
        } else {
          response = await fetch(`${API_BASE}/api/chat`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {})
            },
            body: JSON.stringify({ messages: history })
          });
        }

        const result = await readResponse(response);
        if (!result.reply || typeof result.reply !== "string") {
          throw new Error("The AI returned an empty response.");
        }
        assistantReply = result.reply;
        pending.textContent = assistantReply;
        pending.classList.remove("pending");
      }

      history.push({ role: "assistant", content: assistantReply });
      clearSelectedFiles();
      saveCurrentConversation();

    } catch (error) {
      console.error("JULLIX error:", error);
      pending.textContent = "JULLIX could not complete your request: " + error.message;
      pending.classList.remove("pending");
      history.pop();
      saveCurrentConversation();

    } finally {
      if (sendBtn) sendBtn.disabled = false;
      input.focus();
    }
  });
}

// ==========================================
// LOGIN AND REGISTRATION UI
// ==========================================

function createAccountUI() {
  let button = $("accountBtn");
  if (!button) {
    button = document.createElement("button");
    button.id = "accountBtn";
    button.type = "button";
    button.className = "account-button";
    button.textContent = "Login / Sign up";
    const parent = sidebar || document.body;
    parent.appendChild(button);
  }

  const modal = document.createElement("div");
  modal.id = "authModal";
  modal.className = "auth-modal";
  modal.hidden = true;
  modal.innerHTML = `
    <div class="auth-card">
      <button type="button" id="authClose" aria-label="Close">×</button>
      <h2 id="authTitle">Login to JULLIX</h2>
      <p>Sign in to save your conversations across devices.</p>
      <form id="authForm">
        <input id="authEmail" type="email" placeholder="Email address" required>
        <input id="authPassword" type="password" placeholder="Password (at least 8 characters)" minlength="8" maxlength="128" required>
        <button id="authSubmit" type="submit">Login</button>
      </form>
      <p id="authError" role="alert"></p>
      <button type="button" id="authSwitch">Create a new account</button>
      <p>You can also continue using JULLIX as a guest.</p>
      <p class="account-legal-links">
        <a href="https://jullix-ai-v2-0-hp3t.onrender.com/privacy-policy" target="_blank" rel="noopener">Privacy Policy</a>
        ·
        <a href="https://jullix-ai-v2-0-hp3t.onrender.com/delete-account" target="_blank" rel="noopener">Request account deletion</a>
      </p>
    </div>
  `;
  document.body.appendChild(modal);

  let mode = "login";
  const deleteButton = document.createElement("button");
  deleteButton.id = "deleteAccountBtn";
  deleteButton.type = "button";
  deleteButton.className = "account-button";
  deleteButton.textContent = "Delete account";
  deleteButton.addEventListener("click", deleteMyAccount);
  button.insertAdjacentElement("afterend", deleteButton);

  button.addEventListener("click", () => {
    if (getToken()) {
      if (confirm("Log out of your JULLIX account?")) logout();
    } else {
      modal.hidden = false;
    }
  });

  $("authClose").addEventListener("click", () => { modal.hidden = true; });
  modal.addEventListener("click", event => {
    if (event.target === modal) modal.hidden = true;
  });

  $("authSwitch").addEventListener("click", () => {
    mode = mode === "login" ? "register" : "login";
    $("authTitle").textContent =
      mode === "login" ? "Login to JULLIX" : "Create your JULLIX account";
    $("authSubmit").textContent = mode === "login" ? "Login" : "Register";
    $("authSwitch").textContent =
      mode === "login" ? "Create a new account" : "I already have an account";
    $("authError").textContent = "";
  });

  $("authForm").addEventListener("submit", async event => {
    event.preventDefault();
    const email = $("authEmail").value.trim();
    const password = $("authPassword").value;
    $("authSubmit").disabled = true;
    $("authError").textContent = "Please wait...";

    try {
      const result = await apiRequest(
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password })
        }
      );
      if (!result.access_token) {
        throw new Error("The server did not return an access token.");
      }
      setAccount(result.access_token, result.user || { email });
      modal.hidden = true;
      $("authPassword").value = "";
      alert("Welcome to JULLIX! Your account is ready.");
      if (confirm("Would you like to load your saved online conversations?")) {
        await loadCloudConversations();
      }
      renderConversationList();
    } catch (error) {
      $("authError").textContent = error.message;
    } finally {
      $("authSubmit").disabled = false;
    }
  });

  updateAccountButton();
}

function updateAccountButton() {
  const button = $("accountBtn");
  if (!button) return;
  const user = getUser();
  button.textContent = getToken()
    ? `Account: ${user?.email || "Logged in"} (Log out)`
    : "Login / Sign up";
  const deleteButton = $("deleteAccountBtn");
  if (deleteButton) deleteButton.hidden = !getToken();
}

// ==========================================
// MOBILE MENU
// ==========================================

const menuButton = $("menuBtn");
if (menuButton) {
  menuButton.addEventListener("click", () => {
    sidebar?.classList.add("open");
    overlay?.classList.add("show");
  });
}

function closeMenu() {
  sidebar?.classList.remove("open");
  overlay?.classList.remove("show");
}

if (overlay) overlay.addEventListener("click", closeMenu);

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    input.value = safeString(button.dataset.prompt);
    input.focus();
    input.dispatchEvent(new Event("input"));
  });
});

document.querySelectorAll(".tool").forEach(button => {
  button.hidden = true;
});

// ==========================================
// PWA INSTALLATION
// ==========================================

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstall = event;
  const button = $("installBtn");
  if (!button) return;
  button.hidden = false;
  button.addEventListener("click", async () => {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    button.hidden = true;
  }, { once: true });
});

// ==========================================
// SERVICE WORKER
// ==========================================

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.error("Service worker error:", error);
    });
  });
}

// ==========================================
// START JULLIX
// ==========================================

createAccountUI();
renderConversationList();

if (getToken()) {
  apiRequest("/api/auth/me")
    .then(user => {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      updateAccountButton();
      return loadCloudConversations();
    })
    .catch(() => {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      updateAccountButton();
    });
}
