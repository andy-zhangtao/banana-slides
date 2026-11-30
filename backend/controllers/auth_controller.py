"""Auth + billing HTTP API."""
import logging
import re
import uuid
from datetime import datetime

from flask import Blueprint, Response, g, request

from models import db, User, Plan, Order, Entitlement
from services.auth_service import (
    ensure_default_plans,
    ensure_entitlement,
    grant_plan_quotas,
    issue_token,
    load_user_from_request,
    mark_order_paid,
    require_auth_if_enabled,
)
from services.payments.epay import (
    EpayConfigError,
    EpayNotConfigured,
    build_alipay_checkout,
    cents_to_epay_money,
    epay_configured,
    extract_notify_params,
    money_equal,
    verify_epay_notify,
)
from utils import bad_request, error_response, not_found, success_response

logger = logging.getLogger(__name__)

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')
billing_bp = Blueprint('billing', __name__, url_prefix='/api/billing')

_EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
_EPAY_PROVIDERS = {'epay', 'alipay'}


def _normalize_email(raw: str) -> str:
    return (raw or '').strip().lower()


@auth_bp.route('/register', methods=['POST'])
def register():
    data = request.get_json(silent=True) or {}
    email = _normalize_email(data.get('email', ''))
    password = data.get('password') or ''
    if not email or not _EMAIL_RE.match(email):
        return bad_request('Valid email is required')
    if not isinstance(password, str) or len(password) < 6:
        return bad_request('Password must be at least 6 characters')
    if User.query.filter_by(email=email).first():
        return error_response('EMAIL_TAKEN', 'Email already registered', 409)

    ensure_default_plans()
    user = User(email=email, status='active')
    user.set_password(password)
    db.session.add(user)
    db.session.flush()

    free = Plan.query.filter_by(code='free', active=True).first()
    ensure_entitlement(user)
    if free:
        grant_plan_quotas(user, free)

    token = issue_token(user.id)
    return success_response({
        'user': user.to_dict(),
        'token': token,
        'entitlement': user.entitlement.to_dict() if user.entitlement else None,
    }, status_code=201)


@auth_bp.route('/login', methods=['POST'])
def login():
    data = request.get_json(silent=True) or {}
    email = _normalize_email(data.get('email', ''))
    password = data.get('password') or ''
    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password):
        return error_response('INVALID_CREDENTIALS', 'Invalid email or password', 401)
    if user.status != 'active':
        return error_response('USER_DISABLED', 'Account disabled', 403)
    token = issue_token(user.id)
    ensure_entitlement(user)
    return success_response({
        'user': user.to_dict(),
        'token': token,
        'entitlement': user.entitlement.to_dict() if user.entitlement else None,
    })


@auth_bp.route('/logout', methods=['POST'])
def logout():
    # Stateless bearer tokens: client discards token.
    return success_response({'logged_out': True})


@auth_bp.route('/me', methods=['GET'])
def me():
    user = load_user_from_request()
    if not user:
        return error_response('UNAUTHORIZED', 'Login required', 401)
    ensure_entitlement(user)
    return success_response({
        'user': user.to_dict(),
        'entitlement': user.entitlement.to_dict() if user.entitlement else None,
    })


@billing_bp.route('/plans', methods=['GET'])
def list_plans():
    ensure_default_plans()
    plans = Plan.query.filter_by(active=True).order_by(Plan.price_cents.asc()).all()
    return success_response({'plans': [p.to_dict() for p in plans]})


@billing_bp.route('/orders', methods=['POST'])
@require_auth_if_enabled
def create_order():
    user = getattr(g, 'current_user', None) or load_user_from_request()
    if user is None:
        # Allow creating order only when logged in even if AUTH_REQUIRED is off
        user = load_user_from_request()
    if user is None:
        return error_response('UNAUTHORIZED', 'Login required', 401)

    data = request.get_json(silent=True) or {}
    plan_id = data.get('plan_id')
    plan_code = data.get('plan_code')
    # Default: mock for local; alipay/epay when you want real checkout.
    provider = (data.get('provider') or 'mock').strip().lower() or 'mock'
    if provider == 'alipay':
        provider = 'epay'

    ensure_default_plans()
    plan = None
    if plan_id:
        plan = Plan.query.get(plan_id)
    elif plan_code:
        plan = Plan.query.filter_by(code=plan_code, active=True).first()
    if not plan or not plan.active:
        return bad_request('Valid plan_id or plan_code is required')

    order = Order(
        id=str(uuid.uuid4()),
        user_id=user.id,
        plan_id=plan.id,
        amount_cents=plan.price_cents,
        currency=plan.currency,
        status='pending',
        provider=provider,
        provider_ref=None,
    )
    db.session.add(order)
    db.session.commit()

    payment = None

    # Mock provider settles immediately so local/dev can exercise the loop.
    if provider == 'mock':
        order.provider_ref = f'mock-{order.id}'
        mark_order_paid(order)
    elif provider in _EPAY_PROVIDERS:
        try:
            payment = build_alipay_checkout(
                out_trade_no=order.id,
                name=plan.name,
                amount_cents=order.amount_cents,
                param=user.id,
                client_ip=request.headers.get('X-Forwarded-For', request.remote_addr),
            )
            order.provider = 'epay'
            db.session.commit()
        except EpayNotConfigured as exc:
            order.status = 'failed'
            order.updated_at = datetime.utcnow()
            db.session.commit()
            return error_response('EPAY_NOT_CONFIGURED', str(exc), 503)
        except EpayConfigError as exc:
            order.status = 'failed'
            order.updated_at = datetime.utcnow()
            db.session.commit()
            return bad_request(str(exc))
    else:
        order.status = 'failed'
        order.updated_at = datetime.utcnow()
        db.session.commit()
        return bad_request(f'Unsupported payment provider: {provider}')

    payload = {'order': order.to_dict()}
    if payment:
        payload['payment'] = payment
        payload['epay_ready'] = epay_configured()
    return success_response(payload, status_code=201)


@billing_bp.route('/orders', methods=['GET'])
def list_orders():
    user = load_user_from_request()
    if not user:
        return error_response('UNAUTHORIZED', 'Login required', 401)
    orders = (
        Order.query.filter_by(user_id=user.id)
        .order_by(Order.created_at.desc())
        .limit(100)
        .all()
    )
    return success_response({'orders': [o.to_dict() for o in orders]})


@billing_bp.route('/orders/<order_id>', methods=['GET'])
def get_order(order_id: str):
    user = load_user_from_request()
    if not user:
        return error_response('UNAUTHORIZED', 'Login required', 401)
    order = Order.query.filter_by(id=order_id, user_id=user.id).first()
    if not order:
        return not_found('Order')
    return success_response({'order': order.to_dict()})


@billing_bp.route('/webhooks/epay', methods=['GET', 'POST'])
def epay_notify():
    """易支付异步通知。验签 + 金额核对通过后入账，响应纯文本 success。"""
    params = extract_notify_params(request.args, request.form)
    ok, reason = verify_epay_notify(params)
    if not ok:
        logger.warning('epay notify rejected: %s params=%s', reason, {k: params.get(k) for k in params if k != 'sign'})
        return Response('fail', status=400, mimetype='text/plain')

    out_trade_no = str(params.get('out_trade_no') or '')
    order = Order.query.get(out_trade_no)
    if not order:
        logger.warning('epay notify unknown order: %s', out_trade_no)
        return Response('fail', status=404, mimetype='text/plain')

    expected_money = cents_to_epay_money(order.amount_cents)
    notified_money = str(params.get('money') or '')
    if not money_equal(expected_money, notified_money):
        logger.error(
            'epay money mismatch order=%s expected=%s got=%s',
            order.id, expected_money, notified_money,
        )
        return Response('fail', status=400, mimetype='text/plain')

    trade_no = str(params.get('trade_no') or '') or None
    if trade_no:
        order.provider_ref = trade_no
    order.provider = 'epay'
    # Idempotent: already-paid orders still return success so epay stops retrying.
    mark_order_paid(order)
    logger.info('epay notify paid order=%s trade_no=%s', order.id, trade_no)
    return Response('success', status=200, mimetype='text/plain')


@billing_bp.route('/epay/return', methods=['GET', 'POST'])
def epay_return():
    """浏览器同步回跳：只查单展示，不在这里发额度。"""
    params = extract_notify_params(request.args, request.form)
    out_trade_no = str(params.get('out_trade_no') or '')
    order = Order.query.get(out_trade_no) if out_trade_no else None
    # Best-effort verify; UI should poll GET /orders/:id as source of truth.
    signed_ok, reason = verify_epay_notify(params) if params.get('sign') else (False, 'no sign')
    return success_response({
        'order': order.to_dict() if order else None,
        'notify_verified': bool(signed_ok),
        'verify_reason': reason,
        'hint': '以异步通知 / 订单查询为准，不要把本页当作入账依据',
    })


@billing_bp.route('/webhooks/<provider>', methods=['POST'])
def payment_webhook(provider: str):
    """Generic JSON webhook for mock / future providers.

    Body JSON: { "order_id": "...", "provider_ref": "...", "status": "paid"|"failed" }
    """
    provider = (provider or '').lower()
    if provider in _EPAY_PROVIDERS:
        # Prefer the dedicated epay notify that returns plain-text success.
        return epay_notify()

    data = request.get_json(silent=True) or {}
    order = None
    if data.get('order_id'):
        order = Order.query.get(data['order_id'])
    elif data.get('provider_ref'):
        order = Order.query.filter_by(
            provider=provider, provider_ref=data['provider_ref']
        ).first()
    if not order:
        return not_found('Order')

    status = (data.get('status') or 'paid').lower()
    if status == 'paid':
        if data.get('provider_ref'):
            order.provider_ref = data['provider_ref']
            order.provider = provider
        mark_order_paid(order)
    elif status == 'failed':
        order.status = 'failed'
        order.updated_at = datetime.utcnow()
        db.session.commit()
    else:
        return bad_request('status must be paid or failed')

    return success_response({'order': order.to_dict()})


@billing_bp.route('/epay/status', methods=['GET'])
def epay_status():
    """Whether epay credentials are present (never returns the key)."""
    from services.payments.epay import get_epay_config
    cfg = get_epay_config()
    return success_response({
        'configured': epay_configured(),
        'pid_set': bool(cfg['pid']),
        'key_set': bool(cfg['key']),
        'submit_url': cfg['submit_url'] or None,
        'notify_url': cfg['notify_url'] or None,
        'return_url': cfg['return_url'] or None,
    })
