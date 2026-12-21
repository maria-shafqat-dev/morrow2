"""Billing status, manual payment submissions, and credit plan metadata."""

from fastapi import APIRouter, Depends, HTTPException
from datetime import datetime
from pydantic import BaseModel, Field

from config import utc_now
import firebase_db
import limits
from deps import get_current_user, compute_subscription

router = APIRouter(prefix="/api/billing", tags=["billing"])
payments_router = APIRouter(prefix="/api/payments", tags=["payments"])

TRIAL_DAYS = 30

class ManualPaymentRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=160)
    plan: str = Field(min_length=1, max_length=80)
    amount_pkr: float = Field(gt=0)
    payment_method: str = Field(pattern="^(easypaisa_qr|bank_transfer)$")
    sender_account: str = Field(min_length=1, max_length=160)
    transaction_id: str = Field(min_length=1, max_length=160)
    payment_datetime: datetime
    receipt_data: str | None = Field(default=None, max_length=8_000_000)
    notes: str | None = Field(default=None, max_length=2000)

@payments_router.post("/submit")
async def submit_manual_payment(payload: ManualPaymentRequest, user: dict = Depends(get_current_user)):
    record = payload.model_dump()
    record.update({"email": user.get("email", ""), "user_id": user["id"], "status": "pending", "created_at": utc_now()})
    ref = firebase_db.payments.document()
    await ref.set(record)
    record["id"] = ref.id
    record["created_at"] = record["created_at"].isoformat()
    return {"payment": record, "message": "Payment submitted successfully! Our team will verify your transaction and activate your plan shortly."}

@payments_router.get("/my")
async def my_payments(user: dict = Depends(get_current_user)):
    query = firebase_db.payments.where("user_id", "==", user["id"]).order_by("created_at", direction="DESCENDING")
    records = []
    async for snap in query.stream():
        row = snap.to_dict() or {}
        row["id"] = snap.id
        if isinstance(row.get("created_at"), datetime): row["created_at"] = row["created_at"].isoformat()
        if isinstance(row.get("payment_datetime"), datetime): row["payment_datetime"] = row["payment_datetime"].isoformat()
        records.append(row)
    return {"payments": records}

# Per-plan one-time token allotment granted on a successful purchase.
PLAN_CONFIG = {
    "starter": {"tokens": 50, "credits": 50, "price": "1,500 PKR", "price_range": "1,500 PKR"},
    "standard": {"tokens": 50, "credits": 50, "price": "1,500 PKR", "price_range": "1,500 PKR"},
    "plus": {"tokens": 100, "credits": 100, "price": "4,000 PKR", "price_range": "4,000 PKR"},
    "premium": {"tokens": 100, "credits": 100, "price": "4,000 PKR", "price_range": "4,000 PKR"},
    "enterprise": {"tokens": 50, "credits": 50, "price": "8,000 PKR", "price_range": "8,000 PKR per account"},
    "pro": {"tokens": 50, "credits": 50, "price": "8,000 PKR", "price_range": "8,000 PKR per account"},
}


class PaymentSuccessRequest(BaseModel):
    plan: str = Field(..., description="Purchased plan: 'starter', 'plus', 'enterprise', 'standard', or 'premium'")
    session_id: str | None = None
    transaction_id: str | None = None


@router.get("/status")
async def billing_status(user: dict = Depends(get_current_user)):
    """Return the caller's current plan / trial / paywall status."""
    return compute_subscription(user)


@router.get("/usage")
async def billing_usage(user: dict = Depends(get_current_user)):
    """Return the caller's 30-day quota/cost usage for the frontend UI."""
    usage = await limits.get_usage(user)
    return {
        "user": user.get("email"),
        "plan": user.get("plan", "free"),
        "usage": usage,
    }


@router.post("/subscribe")
async def subscribe(user: dict = Depends(get_current_user), plan: str = "pro"):
    """Legacy simulation endpoint; never grant paid access without verification."""
    raise HTTPException(
        status_code=410,
        detail="Checkout confirmation is not available through this endpoint. Paid access requires a verified payment-provider event.",
    )


@router.post("/success")
async def payment_success(payload: PaymentSuccessRequest, user: dict = Depends(get_current_user)):
    """Legacy callback; client-supplied success is not proof of payment."""
    raise HTTPException(
        status_code=410,
        detail="Payment confirmation must come from a verified payment-provider event.",
    )


@router.post("/cancel")
async def cancel(user: dict = Depends(get_current_user)):
    """Cancel Pro. Access remains until the current period ends, then the
    user falls back to whatever trial window is still valid."""
    ref = firebase_db.users.document(user["id"])
    await ref.update({"subscribed": False, "plan": "free"})
    updated = await firebase_db.get(ref)
    return {**compute_subscription(updated), "message": "Pro cancelled. You keep access until your period ends."}

