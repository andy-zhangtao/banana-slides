"""Epay V1 (Alipay channel) sign / checkout / notify tests."""
import hashlib

from services.payments.epay import (
    build_alipay_checkout,
    cents_to_epay_money,
    money_equal,
    sign_epay_params,
    verify_epay_sign,
)


def test_cents_to_epay_money():
    assert cents_to_epay_money(9900) == '99.00'
    assert cents_to_epay_money(1) == '0.01'
    assert cents_to_epay_money(100) == '1.00'
    assert money_equal('99.00', '99.0')
    assert money_equal('99.00', '99.00')
    assert not money_equal('99.00', '98.00')


def test_sign_epay_params_stable():
    key = 'testkey'
    params = {
        'pid': '1001',
        'type': 'alipay',
        'out_trade_no': 'order-1',
        'notify_url': 'https://example.com/notify',
        'return_url': 'https://example.com/return',
        'name': 'Starter',
        'money': '99.00',
        'sign_type': 'MD5',
        'sign': 'should-be-ignored',
        'empty': '',
    }
    sign = sign_epay_params(params, key)
    # Recompute manually
    pieces = [
        'money=99.00',
        'name=Starter',
        'notify_url=https://example.com/notify',
        'out_trade_no=order-1',
        'pid=1001',
        'return_url=https://example.com/return',
        'type=alipay',
    ]
    expected = hashlib.md5(('&'.join(pieces) + key).encode()).hexdigest()
    assert sign == expected
    assert verify_epay_sign({**params, 'sign': sign}, key)
    assert not verify_epay_sign({**params, 'sign': 'deadbeef'}, key)


def test_create_order_epay_not_configured(client, app):
    app.config['AUTH_REQUIRED'] = False
    app.config['EPAY_API_URL'] = ''
    app.config['EPAY_PID'] = ''
    app.config['EPAY_KEY'] = ''

    reg = client.post('/api/auth/register', json={
        'email': 'epay-user@example.com',
        'password': 'secret12',
    })
    token = reg.get_json()['data']['token']
    headers = {'Authorization': f'Bearer {token}'}

    plans = client.get('/api/billing/plans').get_json()['data']['plans']
    starter = next(p for p in plans if p['code'] == 'starter')

    resp = client.post('/api/billing/orders', json={
        'plan_id': starter['id'],
        'provider': 'alipay',
    }, headers=headers)
    assert resp.status_code == 503
    assert resp.get_json()['error']['code'] == 'EPAY_NOT_CONFIGURED'


def test_create_order_epay_checkout_and_notify(client, app):
    app.config['AUTH_REQUIRED'] = False
    app.config['EPAY_API_URL'] = 'https://pay.example.com/'
    app.config['EPAY_PID'] = '1001'
    app.config['EPAY_KEY'] = 'super-secret-key'
    app.config['PUBLIC_BASE_URL'] = 'https://ppt.example.com'
    app.config['EPAY_NOTIFY_URL'] = ''
    app.config['EPAY_RETURN_URL'] = 'https://ppt.example.com/billing/return'

    status = client.get('/api/billing/epay/status')
    assert status.status_code == 200
    assert status.get_json()['data']['configured'] is True

    reg = client.post('/api/auth/register', json={
        'email': 'epay-pay@example.com',
        'password': 'secret12',
    })
    token = reg.get_json()['data']['token']
    headers = {'Authorization': f'Bearer {token}'}
    before = client.get('/api/auth/me', headers=headers).get_json()['data']['entitlement']

    plans = client.get('/api/billing/plans').get_json()['data']['plans']
    starter = next(p for p in plans if p['code'] == 'starter')

    created = client.post('/api/billing/orders', json={
        'plan_code': 'starter',
        'provider': 'alipay',
    }, headers=headers)
    assert created.status_code == 201
    body = created.get_json()['data']
    order = body['order']
    payment = body['payment']
    assert order['status'] == 'pending'
    assert order['provider'] == 'epay'
    assert payment['channel'] == 'alipay'
    assert payment['pay_url'].endswith('/submit.php')
    assert payment['params']['type'] == 'alipay'
    assert payment['params']['money'] == cents_to_epay_money(starter['price_cents'])
    assert payment['params']['sign']
    assert payment['params']['notify_url'] == 'https://ppt.example.com/api/billing/webhooks/epay'

    # Forge notify with correct sign
    notify = {
        'pid': '1001',
        'trade_no': 'EPAY-TRADE-1',
        'out_trade_no': order['id'],
        'type': 'alipay',
        'name': starter['name'],
        'money': payment['params']['money'],
        'trade_status': 'TRADE_SUCCESS',
    }
    notify['sign'] = sign_epay_params(notify, 'super-secret-key')
    notify['sign_type'] = 'MD5'

    bad = client.get('/api/billing/webhooks/epay', query_string={**notify, 'sign': 'bad'})
    assert bad.status_code == 400
    assert bad.data.decode() == 'fail'

    ok = client.get('/api/billing/webhooks/epay', query_string=notify)
    assert ok.status_code == 200
    assert ok.data.decode() == 'success'

    # Idempotent second notify
    ok2 = client.get('/api/billing/webhooks/epay', query_string=notify)
    assert ok2.status_code == 200
    assert ok2.data.decode() == 'success'

    me = client.get('/api/auth/me', headers=headers).get_json()['data']
    after = me['entitlement']
    assert after['quota_images_remaining'] == before['quota_images_remaining'] + starter['quota_images']

    detail = client.get(f"/api/billing/orders/{order['id']}", headers=headers)
    assert detail.get_json()['data']['order']['status'] == 'paid'
    assert detail.get_json()['data']['order']['provider_ref'] == 'EPAY-TRADE-1'


def test_build_alipay_checkout_unit(app):
    app.config['EPAY_API_URL'] = 'https://pay.example.com'
    app.config['EPAY_PID'] = '9'
    app.config['EPAY_KEY'] = 'k'
    app.config['EPAY_NOTIFY_URL'] = 'https://app.example.com/n'
    app.config['EPAY_RETURN_URL'] = 'https://app.example.com/r'
    with app.app_context():
        checkout = build_alipay_checkout(
            out_trade_no='abc',
            name='套餐',
            amount_cents=100,
        )
        assert checkout['params']['money'] == '1.00'
        assert verify_epay_sign(checkout['params'], 'k')
