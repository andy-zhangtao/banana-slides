"""彩虹易支付 / epay V1 协议适配（支付宝通道）。

接入信息通过环境变量配置，未配齐时下单返回明确错误，不会假装已收款：

- EPAY_API_URL   平台根地址，如 https://pay.example.com/（会拼 submit.php）
- EPAY_PID       商户 ID
- EPAY_KEY       商户密钥（只放服务端）
- EPAY_NOTIFY_URL 可选；默认 PUBLIC_BASE_URL + /api/billing/webhooks/epay
- EPAY_RETURN_URL 可选；支付完成浏览器回跳（仅展示，不作为入账依据）
- PUBLIC_BASE_URL 本服务对外根地址，如 https://ppt.openss.cc
"""
from __future__ import annotations

import hashlib
import logging
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Dict, Mapping, Optional, Tuple
from urllib.parse import urljoin

from flask import current_app

logger = logging.getLogger(__name__)

PROVIDER_NAME = 'epay'
CHANNEL_ALIPAY = 'alipay'


class EpayNotConfigured(RuntimeError):
    """Required epay credentials are missing."""


class EpayConfigError(ValueError):
    """Epay config present but invalid."""


def cents_to_epay_money(amount_cents: int) -> str:
    """Convert integer cents to epay money string with exactly 2 decimals."""
    if amount_cents is None or int(amount_cents) < 0:
        raise EpayConfigError('amount_cents must be >= 0')
    yuan = (Decimal(int(amount_cents)) / Decimal(100)).quantize(
        Decimal('0.01'), rounding=ROUND_HALF_UP
    )
    return f'{yuan:.2f}'


def money_equal(a: str, b: str) -> bool:
    try:
        return Decimal(str(a)) == Decimal(str(b))
    except (InvalidOperation, TypeError):
        return False


def _strip_trailing_slash(url: str) -> str:
    return (url or '').rstrip('/')


def sign_epay_params(params: Mapping[str, Any], key: str) -> str:
    """MD5 sign per epay V1: sorted k=v&... + KEY, lowercase hex."""
    if not key:
        raise EpayConfigError('EPAY_KEY is empty')
    items = []
    for name in sorted(params.keys(), key=str):
        if name in ('sign', 'sign_type'):
            continue
        value = params[name]
        if value is None:
            continue
        text = str(value)
        if text == '':
            continue
        items.append(f'{name}={text}')
    raw = '&'.join(items) + key
    return hashlib.md5(raw.encode('utf-8')).hexdigest()


def verify_epay_sign(params: Mapping[str, Any], key: str) -> bool:
    import hmac

    provided = params.get('sign')
    if not provided or not isinstance(provided, str):
        return False
    expected = sign_epay_params(params, key)
    return hmac.compare_digest(provided.lower(), expected.lower())


def get_epay_config() -> Dict[str, str]:
    cfg = current_app.config
    api_url = (cfg.get('EPAY_API_URL') or '').strip()
    pid = str(cfg.get('EPAY_PID') or '').strip()
    key = (cfg.get('EPAY_KEY') or '').strip()
    public_base = _strip_trailing_slash((cfg.get('PUBLIC_BASE_URL') or '').strip())
    notify = (cfg.get('EPAY_NOTIFY_URL') or '').strip()
    if not notify and public_base:
        notify = f'{public_base}/api/billing/webhooks/epay'
    return_url = (cfg.get('EPAY_RETURN_URL') or '').strip()
    if not return_url and public_base:
        # Backend JSON return page; frontends can override EPAY_RETURN_URL to their UI.
        return_url = f'{public_base}/api/billing/epay/return'

    submit_url = ''
    if api_url:
        base = api_url if api_url.endswith('/') else api_url + '/'
        if api_url.rstrip('/').endswith('submit.php'):
            submit_url = api_url
        else:
            submit_url = urljoin(base, 'submit.php')

    return {
        'api_url': api_url,
        'submit_url': submit_url,
        'pid': pid,
        'key': key,
        'notify_url': notify,
        'return_url': return_url,
        'public_base_url': public_base,
    }


def epay_configured() -> bool:
    c = get_epay_config()
    return bool(c['pid'] and c['key'] and c['submit_url'] and c['notify_url'])


def require_epay_config() -> Dict[str, str]:
    c = get_epay_config()
    missing = []
    if not c['pid']:
        missing.append('EPAY_PID')
    if not c['key']:
        missing.append('EPAY_KEY')
    if not c['submit_url']:
        missing.append('EPAY_API_URL')
    if not c['notify_url']:
        missing.append('EPAY_NOTIFY_URL or PUBLIC_BASE_URL')
    if missing:
        raise EpayNotConfigured(
            '易支付未配置完整，缺少: ' + ', '.join(missing)
        )
    return c


def build_alipay_checkout(
    *,
    out_trade_no: str,
    name: str,
    amount_cents: int,
    param: Optional[str] = None,
    client_ip: Optional[str] = None,
) -> Dict[str, Any]:
    """Build signed submit.php checkout payload for Alipay via epay."""
    cfg = require_epay_config()
    money = cents_to_epay_money(amount_cents)
    if Decimal(money) <= 0:
        raise EpayConfigError('订单金额必须大于 0 才能走易支付')

    payload: Dict[str, Any] = {
        'pid': cfg['pid'],
        'type': CHANNEL_ALIPAY,
        'out_trade_no': out_trade_no,
        'notify_url': cfg['notify_url'],
        'return_url': cfg['return_url'] or cfg['notify_url'],
        'name': (name or 'Banana Slides')[:127],
        'money': money,
    }
    if param:
        payload['param'] = str(param)[:2000]
    if client_ip:
        payload['clientip'] = client_ip

    payload['sign'] = sign_epay_params(payload, cfg['key'])
    payload['sign_type'] = 'MD5'

    return {
        'provider': PROVIDER_NAME,
        'channel': CHANNEL_ALIPAY,
        'pay_url': cfg['submit_url'],
        'method': 'POST',
        'params': payload,
    }


def verify_epay_notify(params: Mapping[str, Any]) -> Tuple[bool, str]:
    """Verify notify signature and success status.

    Returns (ok, reason). ok=True only when sign valid and trade_status success.
    """
    try:
        cfg = require_epay_config()
    except EpayNotConfigured as exc:
        return False, str(exc)

    if not verify_epay_sign(params, cfg['key']):
        return False, 'invalid sign'

    pid = str(params.get('pid') or '')
    if pid and pid != str(cfg['pid']):
        return False, 'pid mismatch'

    status = str(params.get('trade_status') or '').upper()
    if status and status not in ('TRADE_SUCCESS', 'SUCCESS'):
        return False, f'trade_status={status}'

    # Some epay forks omit trade_status on success; require out_trade_no + money at least.
    if not params.get('out_trade_no'):
        return False, 'missing out_trade_no'
    if params.get('money') in (None, ''):
        return False, 'missing money'

    return True, 'ok'


def extract_notify_params(args: Mapping[str, Any], form: Mapping[str, Any]) -> Dict[str, Any]:
    """Merge GET/POST notify params into a flat dict of strings."""
    merged: Dict[str, Any] = {}
    for source in (args, form):
        for key, value in source.items():
            if isinstance(value, (list, tuple)):
                value = value[0] if value else ''
            merged[key] = value
    return merged
