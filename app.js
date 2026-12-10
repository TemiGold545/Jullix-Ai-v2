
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

// Newly selected files.
let selectedFiles = [];

// Files already attached to the current conversation.
// These are reused for follow-up questions during this session.
let activeFiles = [];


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
    content: message.content
  }));

  const firstUserMessage = history.find(
    message => message.role === "user"
  );

  if (firstUserMessage) {
    conversation.title =
      firstUserMessage.content.slice(0, 38) +
      (firstUserMessage.content.length > 38 ? "..." : "");
  }

  conversation.updatedAt = Date.now();

  conversations.sort(
    (a, b) => b.updatedAt - a.updatedAt
  );

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(conversations)
    );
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
  const conversation = getSavedConversations().find(
    item => item.id === id
  );

  if (!conversation) return;

  activeConversationId = conversation.id;

  history = Array.isArray(conversation.messages)
    ? conversation.messages.map(message => ({
        role: message.role,
        content: message.content
      }))
    : [];

  // Previously uploaded binary files cannot be restored from localStorage.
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

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(conversations)
    );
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
// TOOLS AND NAVIGATION
// ==========================================

function setTool(tool) {
  activeTool = tool;

  const currentTool = document.getElementById("currentTool");

  if (currentTool) {
    currentTool.textContent =
      tool === "Chat" ? "AI Chat" : tool;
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
      `${tool} is part of the JULLIX AI workspace roadmap. This tool is not connected yet. The first release is setting up the core chat experience.`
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

  bubble.textContent = content;

  row.append(avatar, bubble);
  messagesEl.appendChild(row);

  messagesEl.scrollTop = messagesEl.scrollHeight;

  return bubble;
}


// ==========================================
// TEXT INPUT
// ==========================================

input.addEventListener("input", () => {
  input.style.height = "auto";

  input.style.height =
    Math.min(input.scrollHeight, 160) + "px";
});


// ==========================================
// FILE UPLOAD AND PREVIEW
// ==========================================

const ALLOWED_EXTENSIONS = [
  "png", "jpg", "jpeg", "webp",
  "pdf", "docx", "txt"
];

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;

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
    const incomingFiles = Array.from(fileInput.files || []);

    for (const file of incomingFiles) {
      const extension = file.name
        .split(".")
        .pop()
        .toLowerCase();

      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        alert(`JULLIX does not support this file type: ${file.name}`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        alert(`${file.name} exceeds the 10 MB limit.`);
        continue;
      }

      const alreadySelected =
        selectedFiles.some(item =>
          item.name === file.name &&
          item.size === file.size
        );

      const alreadyActive =
        activeFiles.some(item =>
          item.name === file.name &&
          item.size === file.size
        );

      if (alreadySelected || alreadyActive) {
        continue;
      }

      if (activeFiles.length + selectedFiles.length >= MAX_FILES) {
        alert(`You can attach a maximum of ${MAX_FILES} files.`);
        break;
      }

      selectedFiles.push(file);
    }

    renderSelectedFiles();

    // Allows selecting the same file again later.
    fileInput.value = "";
  });
}


// ==========================================
// SEND MESSAGE AND FILES TO BACKEND
// ==========================================

form.addEventListener("submit", async event => {
  event.preventDefault();

  const text = input.value.trim();

  if (sendBtn.disabled) return;

  if (!text && !selectedFiles.length && !activeFiles.length) {
    return;
  }

  if (activeTool !== "Chat") {
    setTool("Chat");
  }

  if (!text && (selectedFiles.length || activeFiles.length)) {
    alert("Please type a question about your attached files.");
    return;
  }

  const filesToSend = [
    ...activeFiles,
    ...selectedFiles
  ];

  if (filesToSend.length > MAX_FILES) {
    alert(`You can attach a maximum of ${MAX_FILES} files.`);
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
    // FormData sends chat history and uploaded files together.
    const formData = new FormData();

    formData.append("messages", JSON.stringify({
      messages: history
    }));

    filesToSend.forEach(file => {
      formData.append("files", file, file.name);
    });

    const response = await fetch(`${API_BASE}/api/chat`, {
      method: "POST",
      body: formData
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.detail || `Request failed (${response.status})`
      );
    }

    if (!data.reply) {
      throw new Error("The AI returned an empty response.");
    }

    pending.textContent = data.reply;
    pending.classList.remove("pending");

    history.push({
      role: "assistant",
      content: data.reply
    });

    // Keep uploaded files available for follow-up questions
    // during this browser session.
    activeFiles = filesToSend.slice();

    clearSelectedFiles();
    saveCurrentConversation();

  } catch (error) {
    pending.textContent =
      `I couldn't complete that request. ${error.message}`;

    pending.classList.remove("pending");

    // Remove the failed user message from saved chat history.
    history.pop();
    saveCurrentConversation();

    console.error("JULLIX chat error:", error);

  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
});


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
        console.error(
          "Service worker registration failed:",
          error
        );
      });
  });
}


// ==========================================
// INITIALIZE
// ==========================================

renderConversationList();

