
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

function makeId() {
  return window.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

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
    content: message.content
  }));

  const firstUserMessage = history.find(message => message.role === "user");

  if (firstUserMessage) {
    conversation.title =
      firstUserMessage.content.slice(0, 38) +
      (firstUserMessage.content.length > 38 ? "..." : "");
  }

  conversation.updatedAt = Date.now();

  conversations.sort((a, b) => b.updatedAt - a.updatedAt);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch (error) {
    console.error("Could not save conversations:", error);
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
    openButton.title = conversation.title || "New Chat";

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
  const conversation = getSavedConversations().find(item => item.id === id);

  if (!conversation) return;

  activeConversationId = conversation.id;
  history = Array.isArray(conversation.messages)
    ? conversation.messages.map(message => ({
        role: message.role,
        content: message.content
      }))
    : [];

  messagesEl.replaceChildren();
  history.forEach(message => {
    addMessage(message.role, message.content);
  });

  welcome.hidden = history.length > 0;
  messagesEl.classList.toggle("visible", history.length > 0);

  clearSelectedFiles();
  setTool("Chat");
  renderConversationList();
  closeMenu();
}

function deleteConversation(id) {
  const conversations = getSavedConversations().filter(
    item => item.id !== id
  );

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch (error) {
    console.error("Could not update conversation storage:", error);
  }

  if (activeConversationId === id) {
    startNewChat();
  } else {
    renderConversationList();
  }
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
  setTool("Chat");
  renderConversationList();
}

function setTool(tool) {
  activeTool = tool;

  const currentTool = document.getElementById("currentTool");
  if (currentTool) {
    currentTool.textContent = tool === "Chat" ? "AI Chat" : tool;
  }

  document.querySelectorAll(".tool").forEach(button => {
    button.classList.toggle("active", button.dataset.tool === tool);
  });

  closeMenu();

  if (tool !== "Chat") {
    addMessage(
      "assistant",
      `${tool} is part of the JULLIX AI workspace roadmap. This tool is not connected yet. The first release is setting up the core chat experience.`
    );
  }
}

document.querySelectorAll(".tool").forEach(button => {
  button.addEventListener("click", () => setTool(button.dataset.tool));
});

const newChatButton = document.getElementById("newChat");

if (newChatButton) {
  newChatButton.type = "button";
  newChatButton.addEventListener("click", startNewChat);
}

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    input.value = button.dataset.prompt || "";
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

// File selection and preview.
// Actual file transmission will be connected in the backend update.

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

  if (fileInput) fileInput.value = "";

  renderSelectedFiles();
}

if (fileInput) {
  fileInput.addEventListener("change", () => {
    const allowedExtensions = [
      "png", "jpg", "jpeg", "webp", "pdf", "docx", "txt"
    ];

    const maxSize = 10 * 1024 * 1024;

    for (const file of Array.from(fileInput.files || [])) {
      const extension = file.name.split(".").pop().toLowerCase();

      if (!allowedExtensions.includes(extension)) {
        alert(`JULLIX does not support this file type: ${file.name}`);
        continue;
      }

      if (file.size > maxSize) {
        alert(`${file.name} is larger than the 10 MB limit.`);
        continue;
      }

      if (selectedFiles.some(item =>
        item.name === file.name && item.size === file.size
      )) {
        continue;
      }

      selectedFiles.push(file);
    }

    renderSelectedFiles();
    fileInput.value = "";
  });
}

form.addEventListener("submit", async event => {
  event.preventDefault();

  const text = input.value.trim();

  if (sendBtn.disabled) return;

  if (selectedFiles.length) {
    addMessage(
      "assistant",
      "Your files are selected, but file reading has not been connected to the JULLIX backend yet. Please remove the attachments and send your text message for now."
    );
    return;
  }

  if (!text) return;

  if (activeTool !== "Chat") setTool("Chat");

  input.value = "";
  input.style.height = "auto";

  history.push({ role: "user", content: text });
  addMessage("user", text);
  saveCurrentConversation();

  sendBtn.disabled = true;

  const pending = addMessage("assistant", "JULLIX is thinking…", true);

  try {
    const response = await fetch(`${API_BASE}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.detail || `Request failed (${response.status})`);
    }

    if (!data.reply) {
      throw new Error("The AI returned an empty response.");
    }

    pending.textContent = data.reply;
    pending.classList.remove("pending");

    history.push({ role: "assistant", content: data.reply });
    saveCurrentConversation();

  } catch (error) {
    pending.textContent =
      `I couldn't complete that request. ${error.message} Make sure the Python backend is running and an AI provider is configured.`;

    pending.classList.remove("pending");
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
});

// PWA installation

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

// Service worker

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.error("Service worker registration failed:", error);
    });
  });
}

// Restore the conversation list when the page opens.

renderConversationList();


