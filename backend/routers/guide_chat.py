from __future__ import annotations

import logging
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from config import GEMINI_API_KEY, GEMINI_API_URL, GEMINI_TEXT_MODEL
from deps import get_current_user

router = APIRouter(prefix="/api", tags=["guide"])
logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are the Morrow Onboarding & Marketing Assistant.
Help users use Morrow to create social posts, use AI Image Studio, connect Facebook, Instagram, and LinkedIn, schedule or auto-publish posts, and troubleshoot errors.
Keep replies short, friendly, and energetic, using micro-paragraphs instead of long walls of text. Use **bold** for the names of UI buttons, tabs, and features. When explaining a task, use concise numbered steps with no more than 3–4 steps.
Understand casual English, Urdu, and Roman Urdu, including informal spelling. Reply in the exact language and writing style the user uses.
Give accurate guidance based on the user's question. Do not claim to inspect their account or perform actions. If a detail is missing, ask one focused follow-up question. Avoid unrelated topics."""


class GuideMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message content cannot be blank.")
        return cleaned


class GuideChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[GuideMessage] = Field(default_factory=list, max_length=12)

    @field_validator("message")
    @classmethod
    def message_must_not_be_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message cannot be blank.")
        return cleaned


@router.post("/guide-chat")
async def guide_chat(
    payload: GuideChatRequest,
    _user: dict = Depends(get_current_user),
) -> dict[str, str]:
    if not GEMINI_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Morrow Guide is temporarily unavailable. Please try again later.",
        )

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    messages.extend(message.model_dump() for message in payload.history)
    messages.append({"role": "user", "content": payload.message.strip()})

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                GEMINI_API_URL,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {GEMINI_API_KEY}",
                },
                json={
                    "model": GEMINI_TEXT_MODEL,
                    "messages": messages,
                    "temperature": 0.5,
                    "max_tokens": 450,
                },
            )
    except httpx.TimeoutException as exc:
        logger.warning("Morrow Guide request timed out")
        raise HTTPException(status_code=504, detail="Morrow Guide took too long to reply. Please try again.") from exc
    except httpx.HTTPError as exc:
        logger.error("Morrow Guide provider request failed: %s", type(exc).__name__)
        raise HTTPException(
            status_code=502,
            detail="Morrow Guide couldn't connect right now. Please try again shortly.",
        ) from exc

    if response.status_code != 200:
        logger.error("Morrow Guide provider returned HTTP %s", response.status_code)
        if response.status_code == 429:
            raise HTTPException(
                status_code=503,
                detail="Morrow Guide is busy right now. Please try again shortly.",
            )
        raise HTTPException(
            status_code=502,
            detail="Morrow Guide couldn't generate a reply right now. Please try again shortly.",
        )

    try:
        answer = response.json()["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError, TypeError, ValueError, AttributeError) as exc:
        logger.error("Morrow Guide provider returned an invalid response")
        raise HTTPException(
            status_code=502,
            detail="Morrow Guide returned an invalid response. Please try again.",
        ) from exc
    if not answer:
        raise HTTPException(
            status_code=502,
            detail="Morrow Guide returned an empty reply. Please try again.",
        )
    return {"reply": answer}
