"""Password helpers and small in-process auth rate limits."""

from collections import defaultdict, deque
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request
from passlib.context import CryptContext


pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except (ValueError, TypeError):
        return False


_attempts: dict[tuple[str, str], deque[float]] = defaultdict(deque)
_attempts_lock = Lock()


async def _rate_limit(request: Request, bucket: str, limit: int, window: int) -> None:
    client = request.client.host if request.client else "unknown"
    key = (bucket, client)
    now = monotonic()
    with _attempts_lock:
        recent = _attempts[key]
        while recent and now - recent[0] >= window:
            recent.popleft()
        if len(recent) >= limit:
            raise HTTPException(status_code=429, detail="Too many attempts. Please try again later.")
        recent.append(now)


async def login_rate_limit(request: Request) -> None:
    await _rate_limit(request, "login", 10, 60)


async def forgot_rate_limit(request: Request) -> None:
    await _rate_limit(request, "forgot-password", 5, 600)
