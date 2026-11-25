"""SaaS activity history for the logged-in user (Firestore).

History exclusively tracks product usage: AI images, competitive analyses,
AI captions, scheduled posts. Auth events are never recorded.
"""
import base64
import binascii
import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import jwt
from pydantic import BaseModel

import firebase_db
from firebase_db import FieldFilter
from config import SECRET_KEY, ALGORITHM
from models import UserAccountUpdate, UserProfileUpdate

router = APIRouter(prefix="/api/user", tags=["user"])
bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)):
    if credentials is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
    except Exception:
        raise HTTPException(status_code=401, detail="Session expired or invalid. Please log in again.")

    email = payload.get("sub")
    user = await firebase_db.user_by_email(email) if email else None
    if not user:
        raise HTTPException(status_code=401, detail="Account no longer exists.")
    from deps import apply_dev_override
    return await apply_dev_override(user)


def _iso_utc(dt):
    if dt is None:
        return None
    from deps import _coerce_dt
    dt = _coerce_dt(dt)
    return dt.isoformat() if dt else None


def _profile(user):
    profile = user.get("profile") or {}
    return {
        "business_name": profile.get("business_name", ""),
        "business_type": profile.get("business_type", ""),
        "industry": profile.get("industry", ""),
        "bio": profile.get("bio", ""),
        "website": profile.get("website", ""),
        "location": profile.get("location", ""),
        "social_accounts": profile.get("social_accounts") or {},
    }


def _validated_avatar(data_url: str) -> str:
    match = re.fullmatch(r"data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})", data_url or "")
    if not match:
        raise HTTPException(status_code=400, detail="Choose a JPG, PNG, or WebP profile photo.")
    mime, encoded = match.groups()
    try:
        image = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="The profile photo could not be read.")
    if len(image) > 160 * 1024:
        raise HTTPException(status_code=413, detail="Profile photos must be 160 KB or smaller.")
    valid_signature = (
        image.startswith(b"\xff\xd8\xff") if mime == "jpeg"
        else image.startswith(b"\x89PNG\r\n\x1a\n") if mime == "png"
        else image.startswith(b"RIFF") and image[8:12] == b"WEBP"
    )
    if not valid_signature:
        raise HTTPException(status_code=400, detail="The uploaded file is not a valid image.")
    return data_url


@router.get("/me")
async def me(user=Depends(get_current_user)):
    return {
        "id": user["id"],
        "username": user.get("username", ""),
        "display_name": user.get("display_name") or user.get("username", ""),
        "email": user.get("email", ""),
        "avatar_url": user.get("avatar_url") or "",
        "created_at": _iso_utc(user.get("created_at")),
        "free_tokens": int(user.get("free_tokens", 0)),
        "is_pro": bool(user.get("subscribed")),
        "profile": _profile(user),
    }


@router.patch("/account")
async def update_account(payload: UserAccountUpdate, user=Depends(get_current_user)):
    updates = {"display_name": payload.display_name}
    if payload.remove_avatar:
        updates["avatar_url"] = ""
    elif "avatar_data_url" in payload.model_fields_set:
        updates["avatar_url"] = _validated_avatar(payload.avatar_data_url)

    await firebase_db.users.document(user["id"]).update(updates)
    return {
        "display_name": payload.display_name,
        "avatar_url": updates.get("avatar_url", user.get("avatar_url") or ""),
    }


@router.patch("/profile")
async def update_profile(payload: UserProfileUpdate, user=Depends(get_current_user)):
    profile = payload.model_dump()
    await firebase_db.users.document(user["id"]).update({"profile": profile})
    return {"profile": profile, "message": "Profile updated."}


def _own_history(user):
    return firebase_db.activities.where(filter=FieldFilter("user_id", "==", user["id"]))


@router.get("/history")
async def get_history(user=Depends(get_current_user)):
    query = _own_history(user).order_by("created_at", direction=firebase_db.DESCENDING).limit(200)
    items = []
    for doc in await firebase_db.fetch(query):
        items.append({
            "id": doc["id"],
            "type": doc.get("type", "event"),
            "title": doc.get("title", ""),
            "detail": doc.get("detail", ""),
            "created_at": _iso_utc(doc.get("created_at")),
        })
    return {"items": items, "count": len(items)}


class HistoryDeleteRequest(BaseModel):
    record_ids: list[str] | None = None
    clear_all: bool = False


@router.delete("/history")
async def clear_history(payload: HistoryDeleteRequest, user=Depends(get_current_user)):
    """Delete specific history records, or wipe everything for this user."""
    if payload.clear_all:
        deleted = await firebase_db.delete_where(_own_history(user))
        print(f"[HISTORY] Cleared {deleted} records for {user.get('email')}")
        return {"message": "History cleared.", "deleted_count": deleted}

    # Malformed ids are ignored rather than failing the whole request.
    valid_ids = [rid for rid in (payload.record_ids or []) if firebase_db.valid_id(rid)]
    if not valid_ids:
        return {"message": "No valid records specified.", "deleted_count": 0}

    docs = await firebase_db.get_many(firebase_db.activities, valid_ids)
    deleted = await firebase_db.delete_refs(
        firebase_db.activities.document(d["id"]) for d in docs if d.get("user_id") == user["id"]
    )
    print(f"[HISTORY] Deleted {deleted} record(s) for {user.get('email')}")
    return {"message": "Records deleted.", "deleted_count": deleted}
