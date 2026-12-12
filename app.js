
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
// ERROR HANDLING
// ==========================================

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
      detail: raw || "The server returned an empty response."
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
    console.error("Conversation deletion error:", error);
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
      `${tool} is part of the JULLIX AI workspace roadmap. This tool is not connected yet.`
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
// IMPROVED IMAGE GENERATION
// ==========================================

function extractImagePrompt(text) {
  if (!text || typeof text !== "string") return null;

  const cleaned = text.trim();

  const imageWords =
    "image|picture|photo|photograph|illustration|artwork|drawing|poster|logo|graphic|visual|portrait|wallpaper|thumbnail|infographic";

  // Requests that clearly mention a visual output.
  const visualRequest = new RegExp(
    "^\\s*(?:(?:can|could|would|will)\\s+you\\s+|i\\s+(?:want|would like|need)\\s+you\\s+to\\s+|please\\s+)?" +
    "(?:please\\s+)?" +
    "(?:generate|create|make|draw|design|render|produce)\\s+" +
    "(?:(?:for\\s+me|me)\\s+)?" +
    "(?:an?\\s+)?(?:" + imageWords + ")\\b\\s*(?:(?:of|showing|about|for)\\s+|[:\\-]\\s*)?(.*)$",
    "i"
  );

  let match = cleaned.match(visualRequest);

  if (match) {
    const prompt = match[1].trim();
    return prompt || cleaned;
  }

  // Conversational image requests.
  const conversationalRequest = new RegExp(
    "^\\s*(?:(?:can|could|would)\\s+you\\s+|please\\s+)?" +
    "(?:show|give|generate|create|make)\\s+" +
    "(?:me\\s+)?(?:an?\\s+)?" +
    "(?:" + imageWords + ")\\b\\s*(?:(?:of|showing|about)\\s+)?(.+)$",
    "i"
  );

  match = cleaned.match(conversationalRequest);

  if (match) {
    return match[1].trim() || cleaned;
  }

  // Direct drawing and visual-design requests.
  const drawRequest = cleaned.match(
    /^\s*(?:(?:can|could|would)\s+you\s+|please\s+)?(?:draw|illustrate|visualize)\s+(?:me\s+)?(?:an?\s+)?(.+)$/i
  );

  if (drawRequest) {
    return drawRequest[1].trim();
  }

  // Requests such as "I want an image of a robot."
  const wantImage = cleaned.match(
    new RegExp(
      "^\\s*i\\s+(?:want|need|would like)\\s+" +
      "(?:an?\\s+)?" + imageWords +
      "\\b\\s+(?:of|showing|about)\\s+(.+)$",
      "i"
    )
  );

  if (wantImage) {
    return wantImage[1].trim();
  }

  return null;
}

async function requestGeneratedImage(prompt) {
  const response = await fetch(`${API_BASE}/api/generate-image`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ prompt })
  });

  return readResponse(response);
}

function showGeneratedImage(bubble, imageData, prompt) {
  if (
    typeof imageData !== "string" ||
    !imageData.trim()
  ) {
    throw new Error("The image server returned invalid image data.");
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
  image.alt = prompt;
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

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height =
    Math.min(input.scrollHeight, 160) + "px";
});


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

  if (fileInput) fileInput.value = "";

  renderSelectedFiles();
}

if (fileInput) {
  fileInput.addEventListener("change", () => {
    for (const file of Array.from(fileInput.files || [])) {
      const extension = file.name.split(".").pop().toLowerCase();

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

form.addEventListener("submit", async event => {
  event.preventDefault();

  const text = input.value.trim();

  if (sendBtn.disabled) return;

  if (!text && !selectedFiles.length && !activeFiles.length) {
    return;
  }

  if (activeTool !== "Chat") setTool("Chat");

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

    let assistantHistoryText;

    if (imagePrompt) {
      pending.textContent =
        "JULLIX is creating your image with Cloudflare AI…";

      const imageResult = await requestGeneratedImage(imagePrompt);

      if (!imageResult.image_data) {
        throw new Error(
          imageResult.detail ||
          "Cloudflare did not return an image."
        );
      }

      showGeneratedImage(
        pending,
        imageResult.image_data,
        imagePrompt
      );

      assistantHistoryText = `[Image generated: ${imagePrompt}]`;

    } else {
      let response;

      if (filesToSend.length > 0) {
        const formData = new FormData();

        formData.append(
          "messages",
          JSON.stringify({ messages: history })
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

      if (!data.reply || typeof data.reply !== "string") {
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
    const message = readableError(error);

    pending.textContent =
      `JULLIX could not complete your request: ${message}`;

    pending.classList.remove("pending");

    history.pop();
    saveCurrentConversation();

    console.error("JULLIX request failed:", error);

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
        console.error("Service worker error:", error);
      });
  });
}


// ==========================================
// INITIALIZE
// ==========================================

renderConversationList();




