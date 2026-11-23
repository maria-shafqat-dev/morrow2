"""Create a Canva design with a generated image as a single editable image element."""

from __future__ import annotations

import base64
import asyncio
import json
import logging
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

import httpx
from PIL import Image, UnidentifiedImageError

logger = logging.getLogger(__name__)
CANVA_API = "https://api.canva.com/rest/v1"


class CanvaAPIError(RuntimeError):
    pass


def _api_error(response: httpx.Response, stage: str) -> CanvaAPIError:
    status = response.status_code
    logger.warning("Canva REST request failed during %s (status=%s)", stage, status)
    if status in {401, 403}:
        return CanvaAPIError(
            "Canva permissions are missing. Enable asset read/write and design content write, then reconnect Canva."
        )
    if status == 429:
        return CanvaAPIError("Canva is receiving too many requests. Please wait a moment and try again.")
    return CanvaAPIError(f"Canva couldn't {stage} (HTTP {status}). Please try again.")


async def create_design_from_image(
    access_token: str,
    image_bytes: bytes,
    filename: str,
) -> dict[str, str]:
    """Upload the image, place it on a matching canvas, and return the Canva edit URL."""
    try:
        with Image.open(BytesIO(image_bytes)) as image:
            width, height = image.size
            image_format = (image.format or "").upper()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise CanvaAPIError("Morrow couldn't read this image. Please generate or choose another image.") from exc

    if not (40 <= width <= 8000 and 40 <= height <= 8000 and width * height <= 25_000_000):
        raise CanvaAPIError("This image's dimensions can't be used for a Canva canvas.")

    extension = {"JPEG": ".jpg", "PNG": ".png", "WEBP": ".webp"}.get(image_format)
    if not extension:
        raise CanvaAPIError("Canva accepts PNG, JPEG, or WebP images from Morrow.")
    title = f"Morrow - {Path(filename).stem[:220]}{extension}"[:255]
    safe_asset_name = title[:50]
    headers = {"Authorization": f"Bearer {access_token}"}

    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, read=90.0)) as client:
        stage = "upload the image"
        metadata = json.dumps(
            {"name_base64": base64.b64encode(safe_asset_name.encode("utf-8")).decode("ascii")},
            separators=(",", ":"),
        )
        uploaded = await client.post(
            f"{CANVA_API}/asset-uploads",
            content=image_bytes,
            headers={
                **headers,
                "Content-Type": "application/octet-stream",
                "Asset-Upload-Metadata": metadata,
            },
        )
        if uploaded.is_error:
            raise _api_error(uploaded, stage)

        job = (uploaded.json() or {}).get("job") or {}
        job_id = job.get("id")
        asset = job.get("asset") or {}
        asset_id = asset.get("id")
        status = (job.get("status") or "").lower()
        if status == "failed":
            raise CanvaAPIError("Canva couldn't add the image to your uploads. Please try again.")

        for _ in range(30):
            if asset_id and status == "success":
                break
            if not job_id:
                raise CanvaAPIError("Canva accepted the upload but didn't return its status.")
            await asyncio.sleep(1)
            stage = "check the image upload"
            poll = await client.get(f"{CANVA_API}/asset-uploads/{job_id}", headers=headers)
            if poll.is_error:
                raise _api_error(poll, stage)
            job = (poll.json() or {}).get("job") or {}
            asset = job.get("asset") or {}
            asset_id = asset.get("id") or asset_id
            status = (job.get("status") or "").lower()
            if status == "failed":
                raise CanvaAPIError("Canva couldn't add the image to your uploads. Please try again.")

        if not asset_id or status != "success":
            raise CanvaAPIError("Canva is still processing the image upload. Please try again in a moment.")

        stage = "create a design"
        created = await client.post(
            f"{CANVA_API}/designs",
            headers={**headers, "Content-Type": "application/json"},
            json={
                "type": "type_and_asset",
                "design_type": {"type": "custom", "width": width, "height": height},
                "asset_id": asset_id,
                "title": title,
            },
        )
        if created.is_error:
            raise _api_error(created, stage)

    design = (created.json() or {}).get("design") or {}
    edit_url = ((design.get("urls") or {}).get("edit_url") or "").strip()
    parsed = urlparse(edit_url)
    if parsed.scheme != "https" or parsed.hostname not in {"canva.com", "www.canva.com"}:
        raise CanvaAPIError("Canva created the design but didn't return a valid edit link.")
    return {"edit_url": edit_url, "title": str(design.get("title") or title)}
