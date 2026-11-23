"""Brand-aware image generation for Morrow's AI Image Studio."""

from __future__ import annotations

import base64
import io
import re
import uuid
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from PIL import Image, ImageDraw, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, Field, field_validator

import firebase_db
import image_provider
import limits
from config import GEMINI_API_KEY, GEMINI_IMAGE_MODEL, utc_now
from deps import deduct_token, get_current_user, require_token
from usage import record_usage

router = APIRouter(prefix="/api/image-studio", tags=["image-studio"])
UPLOAD_DIR = Path(__file__).resolve().parent.parent / "static" / "uploads"
MAX_LOGO_BYTES = 5 * 1024 * 1024
MAX_PROMPT_LENGTH = 3000
HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"


class BrandProfileUpdate(BaseModel):
    brand_name: str = Field(default="", max_length=120)
    brand_voice: str = Field(default="", max_length=600)
    colors: list[str] = Field(default_factory=lambda: ["#6D5DFC", "#49C6B5", "#F4C84A"], max_length=5)

    @field_validator("colors")
    @classmethod
    def validate_colors(cls, values: list[str]) -> list[str]:
        colors = [value.strip().upper() for value in values[:5] if isinstance(value, str)]
        if any(not HEX_COLOR.fullmatch(value) for value in colors):
            raise ValueError("Use six-digit hex colors, such as #6D5DFC.")
        return colors or ["#6D5DFC", "#49C6B5", "#F4C84A"]


def _profile_ref(user: dict):
    return firebase_db.image_studio_profiles.document(user["id"])


async def _profile(user: dict) -> dict:
    snapshot = await _profile_ref(user).get()
    return snapshot.to_dict() if snapshot.exists else {}


def _logo_url(request: Request, filename: str | None) -> str | None:
    if not filename:
        return None
    return f"{str(request.base_url).rstrip('/')}/uploads/{filename}"


def _profile_response(request: Request, profile: dict) -> dict:
    return {
        "brand_name": profile.get("brand_name", ""),
        "brand_voice": profile.get("brand_voice", ""),
        "colors": profile.get("colors") or ["#6D5DFC", "#49C6B5", "#F4C84A"],
        "logo_url": _logo_url(request, profile.get("logo_filename")),
    }


@router.get("/providers")
async def provider_status(user: dict = Depends(get_current_user)):
    pollinations = image_provider.status()
    return {
        "providers": {
            "pollinations": {
                "available": bool(pollinations.get("configured") and pollinations.get("available")),
                "configured": bool(pollinations.get("configured")),
                "tier": pollinations.get("tier"),
                "reason": pollinations.get("reason") or pollinations.get("headline") or "",
                "model": "Pollinations image model",
            },
            "gemini": {
                "available": bool(GEMINI_API_KEY),
                "configured": bool(GEMINI_API_KEY),
                "model": GEMINI_IMAGE_MODEL,
                "reason": "Add GEMINI_API_KEY to backend/.env to enable Gemini." if not GEMINI_API_KEY else "",
            },
        }
    }


@router.get("/brand-profile")
async def get_brand_profile(request: Request, user: dict = Depends(get_current_user)):
    return _profile_response(request, await _profile(user))


@router.put("/brand-profile")
async def save_brand_profile(payload: BrandProfileUpdate, request: Request, user: dict = Depends(get_current_user)):
    values = payload.model_dump()
    values.update({"user_id": user["id"], "updated_at": utc_now()})
    await _profile_ref(user).set(values, merge=True)
    profile = await _profile(user)
    return {"profile": _profile_response(request, profile), "message": "Brand kit saved."}


@router.post("/logo")
async def upload_brand_logo(request: Request, file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    content_type = (file.content_type or "").lower()
    if content_type not in {"image/png", "image/jpeg", "image/webp"}:
        raise HTTPException(status_code=415, detail="Choose a PNG, JPEG, or WebP logo.")
    raw = await file.read(MAX_LOGO_BYTES + 1)
    if len(raw) > MAX_LOGO_BYTES:
        raise HTTPException(status_code=413, detail="Logo files must be 5 MB or smaller.")
    if not raw:
        raise HTTPException(status_code=400, detail="The logo file is empty.")
    try:
        with Image.open(io.BytesIO(raw)) as source:
            if source.format not in {"PNG", "JPEG", "WEBP"}:
                raise HTTPException(status_code=415, detail="Choose a PNG, JPEG, or WebP logo.")
            logo = ImageOps.exif_transpose(source).convert("RGBA")
            logo.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            logo.save(buffer, format="PNG", optimize=True)
    except UnidentifiedImageError as exc:
        raise HTTPException(status_code=400, detail="That file isn't a readable image.") from exc

    filename = f"image-studio-{uuid.uuid4().hex}.png"
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    (UPLOAD_DIR / filename).write_bytes(buffer.getvalue())

    ref = _profile_ref(user)
    previous = await _profile(user)
    await ref.set({"user_id": user["id"], "logo_filename": filename, "updated_at": utc_now()}, merge=True)
    old_filename = previous.get("logo_filename")
    if old_filename and old_filename != filename and Path(old_filename).name == old_filename:
        old_path = (UPLOAD_DIR / old_filename).resolve()
        if old_path.parent == UPLOAD_DIR.resolve() and old_path.exists():
            old_path.unlink()
    return {"logo_url": _logo_url(request, filename)}


@router.delete("/logo")
async def delete_brand_logo(user: dict = Depends(get_current_user)):
    ref = _profile_ref(user)
    profile = await _profile(user)
    filename = profile.get("logo_filename")
    await ref.set({"logo_filename": None, "updated_at": utc_now()}, merge=True)
    if filename and Path(filename).name == filename:
        path = (UPLOAD_DIR / filename).resolve()
        if path.parent == UPLOAD_DIR.resolve() and path.exists():
            path.unlink()
    return {"logo_url": None}


def _brand_prompt(prompt: str, profile: dict, has_logo: bool) -> str:
    colors = profile.get("colors") or []
    notes = []
    if profile.get("brand_name"):
        notes.append(f"Brand: {profile['brand_name']}.")
    if colors:
        notes.append(f"Use this brand color palette thoughtfully: {', '.join(colors)}.")
    if profile.get("brand_voice"):
        notes.append(f"Reflect this brand voice in the visual mood: {profile['brand_voice']}.")
    if has_logo:
        notes.append("The reference image is the brand logo. Keep the design clear around the lower-right corner; the original logo will be placed there exactly after generation. Do not invent or redraw logo lettering.")
    brand_guidance = "\n".join(notes)
    return f"Create a polished social media visual for this request:\n{prompt.strip()}\n\nBrand direction:\n{brand_guidance or 'Keep the visual polished, distinctive, and suitable for social media.'}"


async def _generate_gemini(prompt: str, logo_bytes: bytes | None) -> tuple[bytes, str]:
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=503, detail="Gemini image generation isn't configured. Add GEMINI_API_KEY to backend/.env.")
    inputs: list[dict] = [{"type": "text", "text": prompt}]
    if logo_bytes:
        inputs.append({
            "type": "image",
            "mime_type": "image/png",
            "data": base64.b64encode(logo_bytes).decode("ascii"),
        })
    try:
        async with httpx.AsyncClient(timeout=180) as client:
            response = await client.post(
                GEMINI_INTERACTIONS_URL,
                headers={"x-goog-api-key": GEMINI_API_KEY, "Api-Revision": "2026-05-20"},
                json={
                    "model": GEMINI_IMAGE_MODEL,
                    "input": inputs,
                    "response_format": {"type": "image", "mime_type": "image/png", "aspect_ratio": "1:1", "image_size": "1K"},
                },
            )
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Gemini image generation took too long. Try again.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Couldn't reach Gemini image generation.") from exc

    if response.is_error:
        if response.status_code in {401, 403}:
            detail = "Gemini rejected the API key or this model isn't enabled for the key. Check Google AI Studio access."
        elif response.status_code == 429:
            detail = "Gemini is rate-limiting image generation. Wait a little, then try again."
        else:
            detail = f"Gemini image generation failed (HTTP {response.status_code})."
        raise HTTPException(status_code=502, detail=detail)

    try:
        data = response.json()
        output_image = data.get("output_image") or {}
        encoded = output_image.get("data")
        if not encoded:
            for step in data.get("steps", []):
                if step.get("type") != "model_output":
                    continue
                for block in step.get("content", []):
                    if block.get("type") == "image" and block.get("data"):
                        encoded = block["data"]
                        break
                if encoded:
                    break
        if not encoded:
            raise ValueError("No image in Gemini response")
        return base64.b64decode(encoded), output_image.get("mime_type") or "image/png"
    except (ValueError, TypeError, KeyError) as exc:
        raise HTTPException(status_code=502, detail="Gemini returned no image. Try a different prompt.") from exc


def _with_logo(image_bytes: bytes, logo_bytes: bytes | None) -> bytes:
    if not logo_bytes:
        return image_bytes
    try:
        base = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
        logo = Image.open(io.BytesIO(logo_bytes)).convert("RGBA")
        box_w, box_h = max(80, int(base.width * 0.22)), max(60, int(base.height * 0.17))
        logo.thumbnail((box_w, box_h), Image.Resampling.LANCZOS)
        pad = max(12, int(base.width * 0.018))
        inset = max(8, int(base.width * 0.012))
        badge = Image.new("RGBA", (logo.width + inset * 2, logo.height + inset * 2), (255, 255, 255, 0))
        draw = ImageDraw.Draw(badge)
        draw.rounded_rectangle((0, 0, badge.width - 1, badge.height - 1), radius=max(8, inset), fill=(255, 255, 255, 232))
        badge.alpha_composite(logo, (inset, inset))
        base.alpha_composite(badge, (max(pad, base.width - badge.width - pad), max(pad, base.height - badge.height - pad)))
        output = io.BytesIO()
        base.save(output, format="PNG", optimize=True)
        return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="The saved logo could not be applied to the generated image.") from exc


def _normalize_png(image_bytes: bytes) -> bytes:
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            image = source.convert("RGBA")
            output = io.BytesIO()
            image.save(output, format="PNG", optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="The image model returned an unsupported image format.") from exc


@router.post("/generate")
async def generate_branded_image(
    prompt: str = Form(..., max_length=MAX_PROMPT_LENGTH),
    provider: str = Form("pollinations"),
    user: dict = Depends(require_token),
):
    if not prompt.strip():
        raise HTTPException(status_code=400, detail="Describe the image you want to create.")
    if provider not in {"pollinations", "gemini"}:
        raise HTTPException(status_code=400, detail="Choose Pollinations or Gemini.")

    profile = await _profile(user)
    logo_bytes = None
    filename = profile.get("logo_filename")
    if filename and Path(filename).name == filename:
        logo_path = (UPLOAD_DIR / filename).resolve()
        if logo_path.parent == UPLOAD_DIR.resolve() and logo_path.is_file():
            logo_bytes = logo_path.read_bytes()
    full_prompt = _brand_prompt(prompt, profile, bool(logo_bytes))

    if provider == "pollinations":
        if image_provider.problem():
            raise HTTPException(status_code=503, detail=image_provider.problem())
    elif not GEMINI_API_KEY:
        raise HTTPException(status_code=503, detail="Gemini image generation isn't configured. Add GEMINI_API_KEY to backend/.env.")

    await limits.check_available(user, "images", 1)
    if provider == "gemini":
        image_bytes, mime_type = await _generate_gemini(full_prompt, logo_bytes)
    else:
        try:
            image_bytes, mime_type = await image_provider.generate(
                full_prompt,
                limits.STARTER_IMAGE_SIZE,
                limits.STARTER_IMAGE_SIZE,
                model="black-forest-labs/flux.1-schnell",
            )
        except image_provider.ImageProviderError as exc:
            raise HTTPException(status_code=exc.http_status, detail=exc.reason) from exc

    image_bytes = _with_logo(_normalize_png(image_bytes), logo_bytes)
    await limits.consume(user, "images", 1, action="image_generation", endpoint="POST /api/image-studio/generate")
    await deduct_token(user)
    await record_usage(user, "image_generation", "Generated a branded image", f"{provider} · {prompt.strip()[:90]}")
    return Response(
        content=image_bytes,
        media_type="image/png" if logo_bytes or mime_type == "image/png" else mime_type,
        headers={"Content-Disposition": 'inline; filename="morrow-branded-image.png"', "X-Image-Provider": provider},
    )
