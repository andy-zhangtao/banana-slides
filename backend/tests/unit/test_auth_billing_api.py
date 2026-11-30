"""Auth + billing MVP API tests."""


def test_register_login_me_flow(client, app):
    app.config['AUTH_REQUIRED'] = False

    reg = client.post('/api/auth/register', json={
        'email': 'Alice@Example.com',
        'password': 'secret12',
    })
    assert reg.status_code == 201
    body = reg.get_json()['data']
    assert body['user']['email'] == 'alice@example.com'
    assert body['token']
    assert body['entitlement']['quota_images_remaining'] >= 0

    bad = client.post('/api/auth/login', json={
        'email': 'alice@example.com',
        'password': 'wrong-password',
    })
    assert bad.status_code == 401

    login = client.post('/api/auth/login', json={
        'email': 'alice@example.com',
        'password': 'secret12',
    })
    assert login.status_code == 200
    token = login.get_json()['data']['token']

    me = client.get('/api/auth/me', headers={'Authorization': f'Bearer {token}'})
    assert me.status_code == 200
    assert me.get_json()['data']['user']['email'] == 'alice@example.com'


def test_auth_required_blocks_create_project(client, app):
    app.config['AUTH_REQUIRED'] = True
    resp = client.post('/api/projects', json={
        'creation_type': 'idea',
        'idea_prompt': 'need login',
    })
    assert resp.status_code == 401

    reg = client.post('/api/auth/register', json={
        'email': 'bob@example.com',
        'password': 'secret12',
    })
    token = reg.get_json()['data']['token']
    ok = client.post(
        '/api/projects',
        json={'creation_type': 'idea', 'idea_prompt': 'ok'},
        headers={'Authorization': f'Bearer {token}'},
    )
    assert ok.status_code == 201
    assert ok.get_json()['data']['project_id']


def test_mock_order_grants_quota(client, app):
    app.config['AUTH_REQUIRED'] = False
    reg = client.post('/api/auth/register', json={
        'email': 'carol@example.com',
        'password': 'secret12',
    })
    token = reg.get_json()['data']['token']
    headers = {'Authorization': f'Bearer {token}'}

    plans = client.get('/api/billing/plans')
    assert plans.status_code == 200
    plan_list = plans.get_json()['data']['plans']
    starter = next(p for p in plan_list if p['code'] == 'starter')

    before = client.get('/api/auth/me', headers=headers).get_json()['data']['entitlement']
    order = client.post('/api/billing/orders', json={
        'plan_id': starter['id'],
        'provider': 'mock',
    }, headers=headers)
    assert order.status_code == 201
    assert order.get_json()['data']['order']['status'] == 'paid'

    after = client.get('/api/auth/me', headers=headers).get_json()['data']['entitlement']
    assert after['quota_images_remaining'] == before['quota_images_remaining'] + starter['quota_images']
    assert after['quota_shells_remaining'] == before['quota_shells_remaining'] + starter['quota_shells']

    listed = client.get('/api/billing/orders', headers=headers)
    assert listed.status_code == 200
    assert len(listed.get_json()['data']['orders']) >= 1
