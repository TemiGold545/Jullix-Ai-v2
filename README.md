# JULLIX AI

**Everything AI. One Destination.**

A responsive, installable web app starter with a static HTML/CSS/JavaScript frontend and a Python FastAPI backend.

## What's included

- Responsive desktop and mobile interface
- Chat interface with conversation history in the current browser session
- Tool navigation for Chat, Writing, Coding, Study, Documents, Images, Voice and Research
- Progressive Web App manifest and service worker
- Python backend with `/api/health` and `/api/chat`
- Provider configuration through environment variables (never put API keys in frontend code)

## Project structure

```text
jullix_ai/
├── frontend/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── manifest.webmanifest
│   ├── sw.js
│   └── icon.svg
├── backend/
│   ├── main.py
│   └── requirements.txt
├── .env.example
└── README.md
```

## Run locally

### 1. Start the Python backend

Python 3.10+ is recommended.

```bash
cd backend
python -m venv .venv
```

Activate it:

- Windows PowerShell: `.venv\Scripts\Activate.ps1`
- macOS/Linux: `source .venv/bin/activate`

Install dependencies and start the server:

```bash
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The API will be available at `http://localhost:8000`.

### 2. Configure an AI provider

Copy `.env.example` to `.env` in the project root, then set:

- `AI_API_KEY`: your provider's secret key
- `AI_BASE_URL`: the provider's OpenAI-compatible API base URL
- `AI_MODEL`: a model supported by your provider

The backend reads these values from the environment. Do not commit `.env` to GitHub or place the API key in browser JavaScript.

For local development, install `python-dotenv` if you want automatic `.env` loading, then add `from dotenv import load_dotenv; load_dotenv()` near the top of `backend/main.py`. Alternatively, set environment variables in your terminal or hosting dashboard.

### 3. Open the frontend

Serve the `frontend` folder using a local static server. For example:

```bash
cd frontend
python -m http.server 5500
```

Open `http://localhost:5500`.

The frontend defaults to the backend URL `http://localhost:8000`. To change it, edit `API_BASE` at the top of `frontend/app.js`.

## Deployment

- **Frontend:** GitHub Pages or another static web host.
- **Backend:** a Python-capable host that supports FastAPI/ASGI.
- Set `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`, and `FRONTEND_ORIGIN` as backend environment variables on the backend host.
- Set `API_BASE` in `frontend/app.js` to the deployed backend URL before publishing the frontend.
- Configure the backend's `FRONTEND_ORIGIN` to the exact deployed frontend origin.

GitHub Pages does not execute Python backend code. A separate Python host is required for live AI chat.

## Current scope

This is the first working foundation. Chat can call an OpenAI-compatible chat-completions endpoint when the backend environment is configured. The other tool sections are clearly marked as coming soon; they are not falsely presented as working features yet. Image generation, voice, document analysis, accounts and persistent cloud memory will be added in later phases.

## Safety and privacy notes

- Never expose provider API keys in frontend code.
- This starter does not include user accounts or cloud-stored chat history.
- Avoid entering private or sensitive information until privacy, authentication and data-retention features have been designed.
