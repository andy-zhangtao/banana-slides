"""Auth tokens, quotas, and default billing plans."""
from __future__ import annotations

import logging
from datetime import datetime
from functools import wraps
from typing import Optional

from flask import current_app, g, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from models import db, User, Plan, Order, Entitlement
from utils import error_response

logger = logging.getLogger(__name__)

TOKEN_MAX_AGE = 60 * 60 * 24 * 14  # 14 days


def auth_required_enabled() -> bool:
    return bool(current_app.config.get('AUTH_REQUIRED', False))


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(
        current_app.config['SECRET_KEY'],
        salt='banana-slides-auth',
    )


def issue_token(user_id: str) -> str:
    return _serializer().dumps({'uid': user_id})


def decode_token(token: str) -> Optional[str]:
    try:
        data = _serializer().loads(token, max_age=TOKEN_MAX_AGE)
    except (BadSignature, SignatureExpired):
        return None
    uid = data.get('uid') if isinstance(data, dict) else None
    return uid if isinstance(uid, str) else None


def get_bearer_token() -> Optional[str]:
    header = request.headers.get('Authorization', '')
    if header.lower().startswith('bearer '):
        return header[7:].strip() or None
    return None


def load_user_from_request() -> Optional[User]:
    token = get_bearer_token()
    if not token:
        return None
    uid = decode_token(token)
    if not uid:
        return None
    return User.query.filter_by(id=uid, status='active').first()


def ensure_default_plans() -> None:
    """Idempotently seed a free + starter plan."""
    defaults = [
        {
            'code': 'free',
            'name': 'Free',
            'price_cents': 0,
            'quota_images': 20,
            'quota_shells': 2,
        },
        {
            'code': 'starter',
            'name': 'Starter',
            'price_cents': 9900,
            'quota_images': 200,
            'quota_shells': 20,
        },
    ]
    for item in defaults:
        existing = Plan.query.filter_by(code=item['code']).first()
        if existing:
            continue
        plan = Plan(
            code=item['code'],
            name=item['name'],
            price_cents=item['price_cents'],
            currency='CNY',
            quota_images=item['quota_images'],
            quota_shells=item['quota_shells'],
            active=True,
        )
        db.session.add(plan)
    db.session.commit()


def ensure_entitlement(user: User) -> Entitlement:
    if user.entitlement:
        return user.entitlement
    ent = Entitlement(
        user_id=user.id,
        quota_images_remaining=0,
        quota_shells_remaining=0,
    )
    db.session.add(ent)
    db.session.commit()
    return ent


def grant_plan_quotas(user: User, plan: Plan) -> Entitlement:
    ent = ensure_entitlement(user)
    ent.quota_images_remaining = int(ent.quota_images_remaining or 0) + int(plan.quota_images or 0)
    ent.quota_shells_remaining = int(ent.quota_shells_remaining or 0) + int(plan.quota_shells or 0)
    ent.updated_at = datetime.utcnow()
    db.session.commit()
    return ent


def consume_quota(user: User, *, images: int = 0, shells: int = 0) -> Entitlement:
    ent = ensure_entitlement(user)
    if images and ent.quota_images_remaining < images:
        raise PermissionError('IMAGE_QUOTA_EXCEEDED')
    if shells and ent.quota_shells_remaining < shells:
        raise PermissionError('SHELL_QUOTA_EXCEEDED')
    ent.quota_images_remaining -= images
    ent.quota_shells_remaining -= shells
    ent.updated_at = datetime.utcnow()
    db.session.commit()
    return ent


def refund_quota(user: User, *, images: int = 0, shells: int = 0) -> Entitlement:
    ent = ensure_entitlement(user)
    ent.quota_images_remaining += images
    ent.quota_shells_remaining += shells
    ent.updated_at = datetime.utcnow()
    db.session.commit()
    return ent


def require_auth_if_enabled(view):
    """Decorator: when AUTH_REQUIRED, demand a valid user on g.current_user."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        user = load_user_from_request()
        g.current_user = user
        if auth_required_enabled() and user is None:
            return error_response('UNAUTHORIZED', 'Login required', 401)
        return view(*args, **kwargs)

    return wrapped


def require_quota(images: int = 0, shells: int = 0):
    """Decorator: consume quota when AUTH_REQUIRED and user is present."""

    def decorator(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            user = getattr(g, 'current_user', None) or load_user_from_request()
            g.current_user = user
            if auth_required_enabled():
                if user is None:
                    return error_response('UNAUTHORIZED', 'Login required', 401)
                try:
                    consume_quota(user, images=images, shells=shells)
                    g._quota_charged = {'images': images, 'shells': shells}
                except PermissionError as exc:
                    code = str(exc)
                    return error_response(code, 'Insufficient quota', 402)
            return view(*args, **kwargs)

        return wrapped

    return decorator


def mark_order_paid(order: Order) -> Order:
    """Mark paid and grant quotas once. Idempotent for webhook retries."""
    if order.status == 'paid':
        # Persist any late provider_ref / provider updates from notify retries.
        order.updated_at = datetime.utcnow()
        db.session.commit()
        return order
    order.status = 'paid'
    order.updated_at = datetime.utcnow()
    db.session.commit()
    if order.plan and order.user:
        grant_plan_quotas(order.user, order.plan)
    return order
