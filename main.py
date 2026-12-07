import os
from typing import List, Literal, Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="JULLIX AI API", version="0.1.0")

frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:5500")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=12000)

class ChatRequest(BaseModel):
    messages: List[Message] = Field(min_length=1, max_length=30)

class ChatResponse(BaseModel):
    reply: str

@app.get("/")
async def root():
    return {"name": "JULLIX AI", "status": "running"}

@app.get("/api/health")
async def health():
    configured = bool(os.getenv("AI_API_KEY") and os.getenv("AI_MODEL"))
    return {"status": "ok", "ai_configured": configured}

@app.post("/api/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest):
    api_key = os.getenv("AI_API_KEY")
    base_url = os.getenv("AI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("AI_MODEL")

    if not api_key or not model:
        raise HTTPException(
            status_code=503,
            detail="JULLIX AI is not connected to an AI provider yet. Add AI_API_KEY and AI_MODEL to the backend environment."
        )

    messages = [
        {
            "role": "system",
            "content": (
                "You are JULLIX AI, a helpful, clear, friendly all-purpose AI assistant. "
                "Be honest about uncertainty and explain things in an age-appropriate way."
            ),
        }
    ]
    messages.extend(m.model_dump() for m in payload.messages)

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={"model": model, "messages": messages, "temperature": 0.7},
            )
            response.raise_for_status()
            data = response.json()
            reply = data["choices"][0]["message"]["content"]
            if not isinstance(reply, str) or not reply.strip():
                raise ValueError("Empty response")
            return ChatResponse(reply=reply.strip())
    except httpx.HTTPStatusError as exc:
        # Keep provider credentials and raw response details out of client errors.
        raise HTTPException(
            status_code=502,
            detail=f"The AI provider returned an error (HTTP {exc.response.status_code}). Check the provider settings."
        )
    except (httpx.RequestError, KeyError, IndexError, ValueError):
        raise HTTPException(
            status_code=502,
            detail="JULLIX AI could not get a valid response from the AI provider. Check the connection and model settings."
        )
