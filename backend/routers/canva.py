"""Connect Canva and send generated images to a new Canva design."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import secrets
import time
from datetime import timedelta
from urllib.parse import urlencode, urlparse

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import RedirectResponse

import firebase_db
from canva_rest import CanvaAPIError, create_design_from_image
from config import (
    CANVA_CLIENT_ID,
    CANVA_CLIENT_SECRET,
    CANVA_REDIRECT_URI,
    CANVA_SCOPES,
    FRONTEND_URL,
    SECRET_KEY,
    utc_now,
)
from deps import get_current_user

router = APIRouter(prefix="/api/canva", tags=["canva"])
AUTHORIZE_URL = "https://www.canva.com/api/oauth/authorize"
TOKEN_URL = "https://api.canva.com/rest/v1/oauth/token"
STATE_TTL_SECONDS = 600
STATE_COOKIE = "morrow_canva_oauth_state"
MAX_IMAGE_BYTES = 12 * 1024 * 1024
_refresh_locks: dict[str, asyncio.Lock] = {}


def _configured() -> bool:
    return bool(CANVA_CLIENT_ID and CANVA_CLIENT_SECRET)


def _cookie_args() -> dict:
    parsed = urlparse(CANVA_REDIRECT_URI)
    return {
        "path": parsed.path or "/",
        "secure": parsed.scheme == "https",
        "httponly": True,
        "samesite": "lax",
    }


def _cipher() -> Fernet:
    key = base64.urlsafe_b64encode(hashlib.sha256(f"{SECRET_KEY}:morrow-canva-oauth".encode()).digest())
    return Fernet(key)


def _seal(value: str) -> str:
    return _cipher().encrypt(value.encode()).decode()


def _unseal(value: str) -> str:
    try:
        return _cipher().decrypt(value.encode()).decode()
    except (InvalidToken, ValueError) as exc:
        raise HTTPException(status_code=503, detail="Canva connection needs to be reconnected.") from exc


def _safe_return_to(value: str | None) -> str:
    return value if value in {"/create", "/image-studio"} else "/create"


def _callback_url(success: bool, reason: str = "", return_to: str = "/create") -> RedirectResponse:
    query = {"canva_connected": "true" if success else "false"}
    if reason:
        query["canva_error"] = reason[:60]
    url = f"{FRONTEND_URL}{_safe_return_to(return_to)}?{urlencode(query)}"
    response = RedirectResponse(url, status_code=302)
    response.delete_cookie(STATE_COOKIE, **_cookie_args())
    return response


def _create_pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


@router.get("/status")
async def canva_status(user: dict = Depends(get_current_user)):
    if not _configured():
        return {"configured": False, "connected": False}
    snapshot = await firebase_db.canva_connections.document(user["id"]).get()
    return {"configured": True, "connected": snapshot.exists}


@router.get("/connect")
async def canva_connect(response: Response, return_to: str = "/create", user: dict = Depends(get_current_user)):
    if not _configured():
        raise HTTPException(status_code=503, detail="Canva isn't configured yet. Add the Canva app credentials to backend/.env.")

    state = secrets.token_urlsafe(32)
    verifier, challenge = _create_pkce()
    await firebase_db.oauth_states.document(state).create({
        "provider": "canva",
        "user_id": user["id"],
        "return_to": _safe_return_to(return_to),
        "code_verifier": verifier,
        "created_at": utc_now(),
        "expires_at": utc_now() + timedelta(seconds=STATE_TTL_SECONDS),
    })
    params = {
        "client_id": CANVA_CLIENT_ID,
        "response_type": "code",
        "code_challenge": challenge,
        "code_challenge_method": "s256",
        "state": state,
        "redirect_uri": CANVA_REDIRECT_URI,
    }
    if CANVA_SCOPES:
        params["scope"] = CANVA_SCOPES
    response.set_cookie(STATE_COOKIE, state, max_age=STATE_TTL_SECONDS, **_cookie_args())
    return {"auth_url": f"{AUTHORIZE_URL}?{urlencode(params)}"}


async def _consume_state(state: str) -> dict | None:
    if not state or len(state) > 128:
        return None
    document = await _pop_canva_state(firebase_db.db.transaction(), firebase_db.oauth_states.document(state))
    if not document:
        return None
    expires = document.get("expires_at")
    if expires is not None:
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=utc_now().tzinfo)
        if expires < utc_now():
            return None
    return document


@firebase_db.async_transactional
async def _pop_canva_state(transaction, ref):
    snapshot = await ref.get(transaction=transaction)
    document = snapshot.to_dict() if snapshot.exists else None
    if not document or document.get("provider") != "canva":
        return None
    transaction.delete(ref)
    return document


async def _exchange_token(data: dict) -> dict:
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            TOKEN_URL,
            data=data,
            auth=(CANVA_CLIENT_ID, CANVA_CLIENT_SECRET),
            headers={"Accept": "application/json"},
        )
    if response.is_error:
        raise HTTPException(status_code=502, detail="Canva authorization failed. Check the app credentials and callback URL.")
    return response.json()


@router.get("/callback")
async def canva_callback(
    request: Request,
    code: str = "",
    state: str = "",
    error: str = "",
):
    oauth_state = await _consume_state(state)
    return_to = _safe_return_to((oauth_state or {}).get("return_to"))
    if error:
        return _callback_url(False, "authorization_cancelled", return_to)
    if not code or not state or request.cookies.get(STATE_COOKIE) != state:
        return _callback_url(False, "invalid_oauth_state", return_to)
    if not oauth_state:
        return _callback_url(False, "expired_oauth_state", return_to)

    try:
        token = await _exchange_token({
            "grant_type": "authorization_code",
            "code": code,
            "code_verifier": oauth_state["code_verifier"],
            "redirect_uri": CANVA_REDIRECT_URI,
        })
        user_id = oauth_state["user_id"]
        expires_in = int(token.get("expires_in", 3600))
        await firebase_db.canva_connections.document(user_id).set({
            "user_id": user_id,
            "access_token_enc": _seal(token["access_token"]),
            "refresh_token_enc": _seal(token["refresh_token"]),
            "expires_at": int(time.time()) + expires_in,
            "scopes": token.get("scope", CANVA_SCOPES),
            "connected_at": utc_now(),
        })
        return _callback_url(True, return_to=return_to)
    except HTTPException:
        return _callback_url(False, "token_exchange_failed", return_to)
    except Exception:
        return _callback_url(False, "connection_save_failed", return_to)


async def _access_token(user_id: str) -> str:
    ref = firebase_db.canva_connections.document(user_id)
    snapshot = await ref.get()
    if not snapshot.exists:
        raise HTTPException(status_code=409, detail="Connect your Canva account first.")

    connection = snapshot.to_dict() or {}
    if int(connection.get("expires_at", 0)) > int(time.time()) + 300:
        return _unseal(connection["access_token_enc"])

    lock = _refresh_locks.setdefault(user_id, asyncio.Lock())
    async with lock:
        snapshot = await ref.get()
        connection = snapshot.to_dict() if snapshot.exists else None
        if not connection:
            raise HTTPException(status_code=409, detail="Connect your Canva account first.")
        if int(connection.get("expires_at", 0)) > int(time.time()) + 300:
            return _unseal(connection["access_token_enc"])
        result = await _exchange_token({
            "grant_type": "refresh_token",
            "refresh_token": _unseal(connection["refresh_token_enc"]),
        })
        expires_in = int(result.get("expires_in", 3600))
        await ref.set({
            **connection,
            "access_token_enc": _seal(result["access_token"]),
            "refresh_token_enc": _seal(result["refresh_token"]),
            "expires_at": int(time.time()) + expires_in,
            "scopes": result.get("scope", connection.get("scopes", CANVA_SCOPES)),
            "refreshed_at": utc_now(),
        })
        return result["access_token"]


@router.post("/make-editable")
async def make_image_editable(
    image: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    if not _configured():
        raise HTTPException(status_code=503, detail="Canva isn't configured yet.")
    mime_type = (image.content_type or "").lower()
    if mime_type not in {"image/png", "image/jpeg", "image/webp"}:
        raise HTTPException(status_code=415, detail="Choose a PNG, JPEG, or WebP image.")
    image_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image is too large for Canva. Choose an image under 12 MB.")
    if not image_bytes:
        raise HTTPException(status_code=400, detail="The selected image is empty.")

    token = await _access_token(user["id"])
    try:
        design = await create_design_from_image(token, image_bytes, image.filename or "Generated image")
    except CanvaAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return design
