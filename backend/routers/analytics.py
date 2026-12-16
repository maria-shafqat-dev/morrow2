from __future__ import annotations

import json
import logging
from datetime import date, timedelta, timezone
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

import firebase_db
from config import utc_now
from deps import get_current_user
from limits import make_cache_key
from routers import social

router = APIRouter(prefix="/api/analytics", tags=["analytics"])
logger = logging.getLogger(__name__)
GRAPH_BASE = "https://graph.facebook.com/v21.0"
CACHE_TTL = timedelta(minutes=15)
PERIOD_DAYS = {"weekly": 7, "monthly": 30}


class MetaAPIError(RuntimeError):
    pass


class MetaGraphAPIError(MetaAPIError):
    pass


def _as_date(value) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _number(value) -> int:
    try:
        return int(float(value or 0))
    except (TypeError, ValueError):
        return 0


def _insight_series(body: dict) -> dict[str, dict[date, int]]:
    result = {}
    for metric in body.get("data") or []:
        points = {}
        for item in metric.get("values") or []:
            day = _as_date(item.get("end_time"))
            if day is not None:
                points[day] = _number(item.get("value"))
        result[metric.get("name", "")] = points
    return result


def _insight_total(body: dict, metric_name: str) -> int:
    for metric in body.get("data") or []:
        if metric.get("name") == metric_name:
            total_value = metric.get("total_value")
            return _number(total_value.get("value") if isinstance(total_value, dict) else total_value)
    return 0


def _post_counts(posts: list[dict], start: date, end: date) -> tuple[dict[date, int], dict[date, int]]:
    likes, comments = {}, {}
    for post in posts:
        day = _as_date(post.get("created_time") or post.get("timestamp"))
        if day is None or day < start or day > end:
            continue
        likes[day] = likes.get(day, 0) + _number(
            (post.get("likes") or {}).get("summary", {}).get("total_count", post.get("like_count"))
        )
        comments[day] = comments.get(day, 0) + _number(
            (post.get("comments") or {}).get("summary", {}).get("total_count", post.get("comments_count"))
        )
    return likes, comments


async def _meta_get(client: httpx.AsyncClient, path: str, token: str, params: dict) -> dict:
    try:
        response = await client.get(
            f"{GRAPH_BASE}/{path.lstrip('/')}",
            params={**params, "access_token": token},
        )
    except httpx.HTTPError as exc:
        raise MetaAPIError(
            f"Meta API request failed for {path.split('/')[0]} ({type(exc).__name__})."
        ) from exc

    try:
        body = response.json()
    except ValueError as exc:
        raise MetaAPIError(f"Meta API returned an invalid response for {path.split('/')[0]}.") from exc
    if response.is_error or body.get("error"):
        error = body.get("error") or {}
        message = error.get("message") or f"HTTP {response.status_code}"
        raise MetaGraphAPIError(f"Meta API error for {path.split('/')[0]}: {message}")
    return body


async def _collect_posts(
    client: httpx.AsyncClient,
    path: str,
    token: str,
    params: dict,
) -> list[dict]:
    posts = []
    url = f"{GRAPH_BASE}/{path.lstrip('/')}"
    request_params = {**params, "access_token": token}
    while url:
        try:
            response = await client.get(url, params=request_params)
        except httpx.HTTPError as exc:
            raise MetaAPIError(
                f"Meta API request failed for {path.split('/')[0]} ({type(exc).__name__})."
            ) from exc
        try:
            body = response.json()
        except ValueError as exc:
            raise MetaAPIError(f"Meta API returned an invalid response for {path.split('/')[0]}.") from exc
        if response.is_error or body.get("error"):
            error = body.get("error") or {}
            message = error.get("message") or f"HTTP {response.status_code}"
            raise MetaGraphAPIError(f"Meta API error for {path.split('/')[0]}: {message}")
        posts.extend(body.get("data") or [])
        url = (body.get("paging") or {}).get("next")
        request_params = {}
    return posts


def _facebook_pages(account: dict) -> list[tuple[str, str]]:
    pages = []
    seen = set()
    for page in account.get("pages") or []:
        page_id = str(page.get("id") or page.get("page_id") or "")
        token = page.get("access_token") or page.get("page_access_token")
        if page_id and token and page_id not in seen:
            pages.append((page_id, token))
            seen.add(page_id)
    page_id = str(account.get("page_id") or "")
    token = account.get("page_access_token") or account.get("access_token")
    if page_id and token and page_id not in seen:
        pages.append((page_id, token))
    return pages


async def _facebook_metrics(account: dict, start: date, end: date) -> dict:
    pages = _facebook_pages(account)
    if not pages:
        raise HTTPException(
            status_code=400,
            detail="Facebook is connected, but no Page ID and Page Access Token are available. Reconnect Facebook.",
        )

    since = (start - timedelta(days=1)).isoformat()
    until = end.isoformat()
    totals = {
        "followers_gained": 0,
        "total_followers": 0,
        "total_likes": 0,
        "total_comments": 0,
        "engaged": 0,
        "reach": 0,
        "followers_by_day": {},
        "likes_by_day": {},
        "comments_by_day": {},
    }

    async with httpx.AsyncClient(timeout=25.0) as client:
        for page_id, token in pages:
            page_info = await _meta_get(
                client,
                page_id,
                token,
                {"fields": "followers_count,fan_count"},
            )
            totals["total_followers"] += _number(
                page_info.get("followers_count") or page_info.get("fan_count")
            )

            try:
                reach_insights = await _meta_get(
                    client,
                    f"{page_id}/insights",
                    token,
                    {
                        "metric": "page_impressions_unique",
                        "period": "day",
                        "since": since,
                        "until": until,
                    },
                )
                reach_series = _insight_series(reach_insights)
                totals["reach"] += sum(
                    count for day, count in reach_series.get("page_impressions_unique", {}).items()
                    if start <= day <= end
                )
            except MetaGraphAPIError as exc:
                logger.warning("Facebook insights metric page_impressions_unique unavailable: %s", exc)

            try:
                engagement_insights = await _meta_get(
                    client,
                    f"{page_id}/insights",
                    token,
                    {
                        "metric": "page_post_engagements",
                        "period": "day",
                        "since": since,
                        "until": until,
                    },
                )
                engagement_series = _insight_series(engagement_insights)
                totals["engaged"] += sum(
                    count for day, count in engagement_series.get("page_post_engagements", {}).items()
                    if start <= day <= end
                )
            except MetaGraphAPIError as exc:
                logger.warning("Facebook insights metric page_post_engagements unavailable: %s", exc)

            posts = await _collect_posts(
                client,
                f"{page_id}/posts",
                token,
                {
                    "fields": "likes.summary(true),comments.summary(true),created_time",
                    "since": since,
                    "until": until,
                    "limit": 100,
                },
            )
            likes, comments = _post_counts(posts, start, end)
            for day, count in likes.items():
                totals["likes_by_day"][day] = totals["likes_by_day"].get(day, 0) + count
            for day, count in comments.items():
                totals["comments_by_day"][day] = totals["comments_by_day"].get(day, 0) + count
            totals["total_likes"] += sum(likes.values())
            totals["total_comments"] += sum(comments.values())

    return totals


def _instagram_accounts(accounts: dict) -> list[tuple[str, str]]:
    found = []
    seen = set()
    for platform in ("instagram", "facebook"):
        account = accounts.get(platform) or {}
        for page in account.get("pages") or []:
            ig_id = str(page.get("instagram_business_id") or page.get("ig_user_id") or "")
            token = page.get("access_token") or page.get("page_access_token")
            if ig_id and token and ig_id not in seen:
                found.append((ig_id, token))
                seen.add(ig_id)
        ig_id = str(account.get("ig_user_id") or account.get("instagram_business_id") or "")
        token = account.get("page_access_token") or account.get("access_token")
        if ig_id and token and ig_id not in seen:
            found.append((ig_id, token))
            seen.add(ig_id)
    return found


async def _instagram_metrics(accounts: dict, start: date, end: date) -> dict:
    profiles = _instagram_accounts(accounts)
    if not profiles:
        raise HTTPException(
            status_code=400,
            detail="Instagram is connected, but no Instagram Business ID and Page Access Token are available. Reconnect Instagram.",
        )

    since = (start - timedelta(days=1)).isoformat()
    until = end.isoformat()
    totals = {
        "followers_gained": 0,
        "total_followers": 0,
        "total_likes": 0,
        "total_comments": 0,
        "engaged": 0,
        "reach": 0,
        "followers_by_day": {},
        "likes_by_day": {},
        "comments_by_day": {},
    }

    async with httpx.AsyncClient(timeout=25.0) as client:
        for ig_id, token in profiles:
            profile = await _meta_get(
                client,
                ig_id,
                token,
                {"fields": "followers_count"},
            )
            totals["total_followers"] += _number(profile.get("followers_count"))

            try:
                reach_insights = await _meta_get(
                    client,
                    f"{ig_id}/insights",
                    token,
                    {
                        "metric": "reach",
                        "period": "day",
                        "since": since,
                        "until": until,
                    },
                )
                reach_series = _insight_series(reach_insights)
                totals["reach"] += sum(
                    count for day, count in reach_series.get("reach", {}).items()
                    if start <= day <= end
                )
            except MetaGraphAPIError as exc:
                logger.warning("Instagram insights metric reach unavailable: %s", exc)

            try:
                engagement_insights = await _meta_get(
                    client,
                    f"{ig_id}/insights",
                    token,
                    {
                        "metric": "accounts_engaged",
                        "period": "day",
                        "since": since,
                        "until": until,
                        "metric_type": "total_value",
                    },
                )
                totals["engaged"] += _insight_total(engagement_insights, "accounts_engaged")
            except MetaGraphAPIError as exc:
                logger.warning("Instagram insights metric accounts_engaged unavailable: %s", exc)

            media = await _collect_posts(
                client,
                f"{ig_id}/media",
                token,
                {"fields": "like_count,comments_count,timestamp", "limit": 100},
            )
            likes, comments = _post_counts(media, start, end)
            for day, count in likes.items():
                totals["likes_by_day"][day] = totals["likes_by_day"].get(day, 0) + count
            for day, count in comments.items():
                totals["comments_by_day"][day] = totals["comments_by_day"].get(day, 0) + count
            totals["total_likes"] += sum(likes.values())
            totals["total_comments"] += sum(comments.values())
    return totals


def _chart_data(period: str, start: date, end: date, metrics: dict) -> list[dict]:
    if period == "weekly":
        days = [start + timedelta(days=index) for index in range((end - start).days + 1)]
        return [
            {
                "label": day.strftime("%a"),
                "followers": metrics["followers_by_day"].get(day, 0),
                "likes": metrics["likes_by_day"].get(day, 0),
                "comments": metrics["comments_by_day"].get(day, 0),
            }
            for day in days
        ]

    buckets = [{"label": f"Week {index + 1}", "followers": 0, "likes": 0, "comments": 0} for index in range(4)]
    span = (end - start).days + 1
    for day_index in range(span):
        day = start + timedelta(days=day_index)
        bucket = min(3, day_index * 4 // span)
        for metric in ("followers", "likes", "comments"):
            source = metrics[f"{metric}_by_day"]
            buckets[bucket][metric] += source.get(day, 0)
    return buckets


def _empty_metrics() -> dict:
    return {
        "followers_gained": 0,
        "total_followers": 0,
        "total_likes": 0,
        "total_comments": 0,
        "engaged": 0,
        "reach": 0,
        "followers_by_day": {},
        "likes_by_day": {},
        "comments_by_day": {},
    }


async def _load_cache(key: str) -> dict | None:
    try:
        doc = await firebase_db.get_by_id(firebase_db.analysis_cache, key)
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Analytics cache unavailable: {exc}") from exc
    if not doc:
        return None
    expires_at = doc.get("expires_at")
    if expires_at is None:
        return None
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= utc_now():
        return None
    try:
        return json.loads(doc.get("payload_json") or "{}")
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=503, detail="Stored analytics cache is invalid; refresh the analytics.") from exc


async def _save_cache(key: str, payload: dict) -> None:
    now = utc_now()
    try:
        await firebase_db.analysis_cache.document(key).set({
            "key": key,
            "payload_json": json.dumps(payload),
            "cached_at": now,
            "expires_at": now + CACHE_TTL,
        })
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Could not save analytics cache: {exc}") from exc


async def _clear_cache(key: str) -> None:
    try:
        await firebase_db.analysis_cache.document(key).delete()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Could not clear analytics cache: {exc}") from exc


@router.get("")
async def get_analytics(
    platform: Literal["all", "facebook", "instagram", "linkedin"] = Query("all"),
    period: Literal["weekly", "monthly"] = Query("weekly"),
    refresh: bool = Query(False),
    user: dict = Depends(get_current_user),
):
    now = utc_now()
    end = now.date()
    start = end - timedelta(days=PERIOD_DAYS[period] - 1)
    cache_key = make_cache_key(("social-analytics", user["id"], platform, period))
    if refresh:
        await _clear_cache(cache_key)
    else:
        cached = await _load_cache(cache_key)
        if cached is not None:
            return cached

    accounts = social.get_user_accounts(user["id"])
    combined = _empty_metrics()
    notes = []
    platforms = ("facebook", "instagram", "linkedin") if platform == "all" else (platform,)

    try:
        for selected in platforms:
            if selected == "linkedin":
                notes.append("Personal profile analytics restricted by LinkedIn")
                continue
            account = accounts.get(selected)
            if selected == "instagram":
                instagram_profiles = _instagram_accounts(accounts)
                if not instagram_profiles:
                    if platform != "all":
                        raise HTTPException(status_code=400, detail="Instagram is not connected.")
                    continue
            elif not account:
                if platform != "all":
                    raise HTTPException(status_code=400, detail=f"{selected.title()} is not connected.")
                continue
            metrics = (
                await _facebook_metrics(account, start, end)
                if selected == "facebook"
                else await _instagram_metrics(accounts, start, end)
            )
            for field in ("followers_gained", "total_followers", "total_likes", "total_comments", "engaged", "reach"):
                combined[field] += metrics[field]
            for field in ("followers_by_day", "likes_by_day", "comments_by_day"):
                for day, count in metrics[field].items():
                    combined[field][day] = combined[field].get(day, 0) + count
    except MetaAPIError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    interacted = min(combined["reach"], combined["engaged"])
    prior_followers = max(0, combined["total_followers"] - combined["followers_gained"])
    payload = {
        "platform": platform,
        "period": period,
        "followers_gained": combined["followers_gained"],
        "total_likes": combined["total_likes"],
        "total_comments": combined["total_comments"],
        "growth_percentage": round(combined["followers_gained"] / prior_followers * 100, 2) if prior_followers else 0,
        "interacted_people": interacted,
        "non_interacted_people": max(0, combined["reach"] - interacted),
        "chart_data": _chart_data(period, start, end, combined),
    }
    if notes:
        payload["note"] = "; ".join(dict.fromkeys(notes))
    elif platform == "all" and not any(accounts.get(name) for name in ("facebook", "instagram")):
        payload["note"] = "Connect a Facebook or Instagram account to see social analytics."

    await _save_cache(cache_key, payload)
    return payload
