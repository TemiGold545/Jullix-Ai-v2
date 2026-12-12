
"use strict";

// ==========================================
// JULLIX AI - MAIN JAVASCRIPT
// ==========================================

const API_BASE = "https://jullix-ai-v2-0.onrender.com";
const STORAGE_KEY = "jullix_conversations_v1";

const form = document.getElementById("chatForm");
const input = document.getElementById("messageInput");
const messagesEl = document.getElementById("messages");
const welcome = document.getElementById("welcome");
const sendBtn = document.getElementById("sendBtn");
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("overlay");
const chatHistoryEl = document.getElementById("chatHistory");
const fileInput = document.getElementById("fileInput");
const attachmentPreview = document.getElementById("attachmentPreview");

let history = [];
let activeConversationId = null;
let activeTool = "Chat";
let deferredInstall = null;
let selectedFiles = [];
let activeFiles = [];

const ALLOWED_EXTENSIONS = [
  "png", "jpg", "jpeg", "webp", "pdf", "docx", "txt"
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;


// ==========================================
// SAFE STRING HELPERS
// ==========================================

function safeString(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function safeTrim(value, fallback = "") {
  return safeString(value, fallback).trim();
}

function readableError(error) {
  if (typeof error === "string") return error;

  if (Array.isArray(error)) {
    return error.map(item => {
      if (typeof item === "string") return item;
      return item?.msg || item?.message || JSON.stringify(item);
    }).join("; ");
  }

  if (error && typeof error === "object") {
    if (typeof error.message === "string") return error.message;
    if (typeof error.detail === "string") return error.detail;
    if (error.detail) return readableError(error.detail);

    return JSON.stringify(error);
  }

  return "An unexpected error occurred.";
}

async function readResponse(response) {
  const raw = await response.text();

  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {
      detail: raw || "The server returned an invalid response."
    };
  }

  if (!response.ok) {
    const detail = data.detail || data.message || data.error;

    throw new Error(
      readableError(detail) ||
      `Server request failed (${response.status}).`
    );
  }

  return data;
}


// ==========================================
// CONVERSATION STORAGE
// ==========================================

function makeId() {
  return window.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getSavedConversations() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "[]"
    );

    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function saveCurrentConversation() {
  if (!history.length) return;

  const conversations = getSavedConversations();

  let conversation = conversations.find(
    item => item.id === activeConversationId
  );

  if (!conversation) {
    activeConversationId = makeId();

    conversation = {
      id: activeConversationId,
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

  const firstUserMessage = history.find(
    message => message.role === "user"
  );

  if (firstUserMessage) {
    const title = safeString(firstUserMessage.content);

    conversation.title =
      title.slice(0, 38) +
      (title.length > 38 ? "..." : "");
  }

  conversation.updatedAt = Date.now();

  conversations.sort((a, b) => b.updatedAt - a.updatedAt);

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(conversations)
    );
  } catch (error) {
    console.error("Conversation storage error:", error);
  }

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

    if (conversation.id === activeConversationId) {
      openButton.classList.add("active");
    }

    openButton.addEventListener("click", () => {
      openConversation(conversation.id);
    });

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "history-delete";
    deleteButton.textContent = "×";
    deleteButton.title = "Delete conversation";

    deleteButton.addEventListener("click", () => {
      deleteConversation(conversation.id);
    });

    item.append(openButton, deleteButton);
    chatHistoryEl.appendChild(item);
  });
}

function openConversation(id) {
  const conversation = getSavedConversations().find(
    item => item.id === id
  );

  if (!conversation) return;

  activeConversationId = conversation.id;

  history = Array.isArray(conversation.messages)
    ? conversation.messages.map(message => ({
        role: message.role,
        content: safeString(message.content)
      }))
    : [];

  activeFiles = [];
  clearSelectedFiles();

  messagesEl.replaceChildren();

  history.forEach(message => {
    addMessage(message.role, message.content);
  });

  welcome.hidden = history.length > 0;
  messagesEl.classList.toggle("visible", history.length > 0);

  setTool("Chat");
  renderConversationList();
  closeMenu();
}

function deleteConversation(id) {
  const conversations = getSavedConversations().filter(
    item => item.id !== id
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(conversations)
  );

  if (activeConversationId === id) {
    startNewChat();
  } else {
    renderConversationList();
  }
}

function startNewChat() {
  history = [];
  activeFiles = [];
  activeConversationId = null;

  messagesEl.replaceChildren();
  messagesEl.classList.remove("visible");

  welcome.hidden = false;
  input.value = "";
  input.style.height = "auto";

  clearSelectedFiles();
  setTool("Chat");
  renderConversationList();
}


// ==========================================
// NAVIGATION
// ==========================================

function setTool(tool) {
  activeTool = tool;

  const currentTool = document.getElementById("currentTool");

  if (currentTool) {
    currentTool.textContent = tool === "Chat" ? "AI Chat" : tool;
  }

  document.querySelectorAll(".tool").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.tool === tool
    );
  });

  closeMenu();

  if (tool !== "Chat") {
    addMessage(
      "assistant",
      `${tool} is not connected yet.`
    );
  }
}

document.querySelectorAll(".tool").forEach(button => {
  button.addEventListener("click", () => {
    setTool(button.dataset.tool);
  });
});

const newChatButton = document.getElementById("newChat");

if (newChatButton) {
  newChatButton.type = "button";
  newChatButton.addEventListener("click", startNewChat);
}

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    input.value = safeString(button.dataset.prompt);
    input.focus();
    input.dispatchEvent(new Event("input"));
  });
});

const menuButton = document.getElementById("menuBtn");

if (menuButton) {
  menuButton.addEventListener("click", () => {
    sidebar?.classList.add("open");
    overlay?.classList.add("show");
  });
}

if (overlay) {
  overlay.addEventListener("click", closeMenu);
}

function closeMenu() {
  sidebar?.classList.remove("open");
  overlay?.classList.remove("show");
}


// ==========================================
// DISPLAY MESSAGES
// ==========================================

function addMessage(role, content, pending = false) {
  welcome.hidden = true;
  messagesEl.classList.add("visible");

  const row = document.createElement("div");
  row.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "assistant" ? "J" : "Y";

  const bubble = document.createElement("div");
  bubble.className =
    "message-content" + (pending ? " pending" : "");

  bubble.textContent = safeString(content);

  row.append(avatar, bubble);
  messagesEl.appendChild(row);

  messagesEl.scrollTop = messagesEl.scrollHeight;

  return bubble;
}


// ==========================================
// IMAGE REQUEST DETECTION
// ==========================================

function extractImagePrompt(text) {
  const cleaned = safeTrim(text);

  if (!cleaned) return null;

  const patterns = [
    /^(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:generate|create|make|draw|design|render|produce)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo|photograph|illustration|artwork|drawing|poster|logo|graphic|visual|portrait|wallpaper|thumbnail|infographic)\b\s*(?:(?:of|showing|about|for)\s+|[:\-]\s*)?(.+)$/i,

    /^(?:(?:can|could|would)\s+you\s+)?(?:please\s+)?(?:show|give)\s+(?:me\s+)?(?:an?\s+)?(?:image|picture|photo)\s+(?:of\s+)?(.+)$/i,

    /^i\s+(?:want|need|would like)\s+(?:you\s+to\s+)?(?:generate|create|make|draw)\s+(?:an?\s+)?(?:image|picture|photo)\s+(?:of\s+)?(.+)$/i,

    /^i\s+(?:want|need|would like)\s+(?:an?\s+)?(?:image|picture|photo)\s+(?:of\s+)?(.+)$/i,

    /^(?:(?:can|could|would)\s+you\s+)?(?:please\s+)?(?:draw|illustrate|visualize)\s+(.+)$/i
  ];

  for (const pattern of patterns) {
    const match = cleaned.match(pattern);

    if (match) {
      const prompt = safeTrim(match[match.length - 1]);

      return prompt || cleaned;
    }
  }

  return null;
}


// ==========================================
// CLOUDFLARE IMAGE GENERATION
// ==========================================

async function requestGeneratedImage(prompt) {
  const safePrompt = safeTrim(prompt);

  if (!safePrompt) {
    throw new Error("Please describe the image you want.");
  }

  const response = await fetch(
    `${API_BASE}/api/generate-image`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        prompt: safePrompt
      })
    }
  );

  const data = await readResponse(response);

  if (!data || typeof data !== "object") {
    throw new Error("The image server returned an invalid response.");
  }

  if (typeof data.image_data !== "string" || !data.image_data) {
    throw new Error(
      safeString(data.detail) ||
      safeString(data.error) ||
      "The image server did not return image data."
    );
  }

  return data;
}

function showGeneratedImage(bubble, imageData, prompt) {
  if (!bubble) {
    throw new Error("The image display area was not found.");
  }

  if (typeof imageData !== "string" || !imageData) {
    throw new Error("Invalid image data received.");
  }

  bubble.replaceChildren();
  bubble.classList.remove("pending");
  bubble.classList.add("generated-image-message");

  const caption = document.createElement("p");
  caption.className = "generated-image-caption";
  caption.textContent = "Here is the image I generated for you:";

  const image = document.createElement("img");
  image.className = "generated-image";

  image.src = imageData.startsWith("data:")
    ? imageData
    : `data:image/png;base64,${imageData}`;

  image.alt = safeString(prompt, "JULLIX generated image");
  image.loading = "lazy";

  image.addEventListener("error", () => {
    caption.textContent =
      "The image was generated, but it could not be displayed.";
  });

  const download = document.createElement("a");
  download.className = "generated-image-download";
  download.href = image.src;
  download.download = "jullix-generated-image.png";
  download.textContent = "⬇ Download image";

  bubble.append(caption, image, download);

  messagesEl.scrollTop = messagesEl.scrollHeight;
}


// ==========================================
// TEXT INPUT
// ==========================================

if (input) {
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height =
      Math.min(input.scrollHeight, 160) + "px";
  });
}


// ==========================================
// FILE UPLOAD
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
    info.textContent =
      `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "attachment-remove";
    remove.textContent = "×";
    remove.title = "Remove attachment";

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

  if (fileInput) {
    fileInput.value = "";
  }

  renderSelectedFiles();
}

if (fileInput) {
  fileInput.addEventListener("change", () => {
    for (const file of Array.from(fileInput.files || [])) {
      const extension = safeTrim(
        file.name.split(".").pop()
      ).toLowerCase();

      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        alert(`Unsupported file type: ${file.name}`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        alert(`${file.name} exceeds the 10 MB limit.`);
        continue;
      }

      const duplicate = [...selectedFiles, ...activeFiles].some(
        item => item.name === file.name && item.size === file.size
      );

      if (duplicate) continue;

      if (selectedFiles.length + activeFiles.length >= MAX_FILES) {
        alert(`You can upload a maximum of ${MAX_FILES} files.`);
        break;
      }

      selectedFiles.push(file);
    }

    renderSelectedFiles();
    fileInput.value = "";
  });
}


// ==========================================
// SEND MESSAGE
// ==========================================

if (form) {
  form.addEventListener("submit", async event => {
    event.preventDefault();

    const text = safeTrim(input?.value);

    if (sendBtn?.disabled) return;

    if (!text && !selectedFiles.length && !activeFiles.length) {
      return;
    }

    if (activeTool !== "Chat") {
      setTool("Chat");
    }

    if (!text) {
      alert("Please type a question about your attached files.");
      return;
    }

    const filesToSend = [...activeFiles, ...selectedFiles];

    if (filesToSend.length > MAX_FILES) {
      alert(`You can upload a maximum of ${MAX_FILES} files.`);
      return;
    }

    input.value = "";
    input.style.height = "auto";

    history.push({
      role: "user",
      content: text
    });

    addMessage("user", text);
    saveCurrentConversation();

    sendBtn.disabled = true;

    const pending = addMessage(
      "assistant",
      filesToSend.length
        ? "JULLIX is reading your files and thinking…"
        : "JULLIX is thinking…",
      true
    );

    try {
      const imagePrompt = filesToSend.length === 0
        ? extractImagePrompt(text)
        : null;

      let assistantHistoryText = "";

      // IMAGE REQUEST: SEND DIRECTLY TO CLOUDFLARE.
      if (imagePrompt) {
        pending.textContent =
          "JULLIX is creating your image with Cloudflare AI…";

        const imageResult =
          await requestGeneratedImage(imagePrompt);

        showGeneratedImage(
          pending,
          imageResult.image_data,
          imagePrompt
        );

        assistantHistoryText =
          `[Image generated: ${imagePrompt}]`;

      } else {
        // NORMAL CHAT OR FILE REQUEST: SEND TO BACKEND CHAT.
        let response;

        if (filesToSend.length > 0) {
          const formData = new FormData();

          formData.append(
            "messages",
            JSON.stringify({
              messages: history
            })
          );

          filesToSend.forEach(file => {
            formData.append("files", file, file.name);
          });

          response = await fetch(`${API_BASE}/api/chat`, {
            method: "POST",
            body: formData
          });

        } else {
          response = await fetch(`${API_BASE}/api/chat`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              messages: history
            })
          });
        }

        const data = await readResponse(response);

        if (typeof data.reply !== "string" || !data.reply.trim()) {
          throw new Error(
            "The AI returned an empty or invalid response."
          );
        }

        pending.textContent = data.reply;
        pending.classList.remove("pending");

        assistantHistoryText = data.reply;
      }

      history.push({
        role: "assistant",
        content: assistantHistoryText
      });

      activeFiles = filesToSend.slice();

      clearSelectedFiles();
      saveCurrentConversation();

    } catch (error) {
      console.error("JULLIX request failed:", error);

      pending.textContent =
        `JULLIX could not complete your request: ${readableError(error)}`;

      pending.classList.remove("pending");

      history.pop();
      saveCurrentConversation();

    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  });
}


// ==========================================
// PWA INSTALLATION
// ==========================================

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstall = event;

  const button = document.getElementById("installBtn");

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

if (
  "serviceWorker" in navigator &&
  location.protocol.startsWith("http")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => {
        console.error("Service worker error:", error);
      });
  });
}


// ==========================================
// INITIALIZE
// ==========================================

renderConversationList();





