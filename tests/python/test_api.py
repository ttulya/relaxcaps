"""Lab 8 API integration/security tests using requests against our own disposable server."""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import time
import uuid
import pytest
import requests

EVIDENCE = []


def check(label, response, expected):
    try:
        body = response.json()
    except requests.JSONDecodeError:
        body = response.text[:200]
    if isinstance(body, dict):
        body = {k: ('[redacted]' if k in {'recoveryCode', 'password', 'code'} and k != 'code' else v) for k, v in body.items()}
        if isinstance(body.get('code'), str) and len(body['code'].replace('-', '')) == 32:
            body['code'] = '[redacted]'
    EVIDENCE.append({'case': label, 'expected': expected, 'actual': response.status_code, 'body': body})
    assert response.status_code == expected
    return body


@pytest.fixture(scope='module')
def app():
    root = Path(__file__).resolve().parents[2]
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    env = dict(os.environ, PORT=str(port), RELAXCAPS_STORAGE='memory')
    server = subprocess.Popen([shutil.which('node'), str(root / 'server.js'), '--memory'], cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(80):
            try:
                response = requests.get(base + '/api/health', timeout=1)
                if response.ok:
                    assert response.json()['storage'] == 'memory'
                    break
            except requests.RequestException:
                time.sleep(0.1)
        else:
            pytest.fail('Disposable test server did not start')
        customer = requests.Session()
        check('login valid user', customer.post(base + '/api/auth/login', json={'login': 'demo_guest', 'password': 'RelaxDemo2026'}, timeout=5), 200)
        admin = requests.Session()
        check('login administrator', admin.post(base + '/api/auth/login', json={'login': 'admin', 'password': 'admin123'}, timeout=5), 200)
        yield base, customer, admin
    finally:
        server.terminate()
        server.wait(timeout=10)
        output = Path(os.environ.get('LAB8_OUTPUT', root / 'test-results'))
        output.mkdir(parents=True, exist_ok=True)
        (output / 'api-evidence.json').write_text(json.dumps(EVIDENCE, ensure_ascii=False, indent=2), encoding='utf-8')


def test_get_200(app):
    base, client, _ = app
    check('GET bookings', client.get(base + '/api/bookings', timeout=5), 200)


def test_post_patch_delete(app):
    base, client, _ = app
    body = {'name': 'Тест Лабораторная', 'phone': '77000009999', 'date': '2035-05-20', 'time': '10:00', 'duration': 2}
    created = check('POST booking', client.post(base + '/api/bookings', json=body, timeout=5), 201)
    url = base + '/api/bookings/' + created['id']
    changed = check('PATCH booking', client.patch(url, json={'duration': 3}, timeout=5), 200)
    assert changed['amount'] == 6240
    check('DELETE booking', client.delete(url, timeout=5), 200)
    check('GET removed booking', client.get(url, timeout=5), 404)


@pytest.mark.parametrize('duration', [1, 24])
def test_duration_boundaries(app, duration):
    base, _, _ = app
    body = check(f'valid duration {duration}', requests.get(base + f'/api/quote?duration={duration}', timeout=5), 200)
    assert body['amount'] > 0


@pytest.mark.parametrize('duration', [0, 25, 1.5])
def test_invalid_duration(app, duration):
    check(f'invalid duration {duration}', requests.get(app[0] + f'/api/quote?duration={duration}', timeout=5), 400)


def test_empty_body(app):
    check('empty JSON', app[1].post(app[0] + '/api/bookings', json={}, timeout=5), 400)


def test_malformed_json(app):
    check('malformed JSON', app[1].post(app[0] + '/api/bookings', data='{bad', headers={'Content-Type': 'application/json'}, timeout=5), 400)


def test_unknown_record(app):
    check('unknown record', app[1].get(app[0] + '/api/bookings/' + str(uuid.uuid4()), timeout=5), 404)


def test_unauthenticated(app):
    check('anonymous protected resource', requests.get(app[0] + '/api/bookings', timeout=5), 401)


def test_user_cannot_admin(app):
    check('role isolation', app[1].get(app[0] + '/api/admin/support', timeout=5), 403)


@pytest.mark.parametrize('password', ['', '123'])
def test_weak_password(app, password):
    body = {'login': 'lab_' + uuid.uuid4().hex[:8], 'password': password, 'firstName': 'Тест', 'lastName': 'Проверка', 'phone': '77000009999'}
    check('weak password', requests.post(app[0] + '/api/auth/register', json=body, timeout=5), 400)


def test_wrong_login(app):
    check('wrong login', requests.post(app[0] + '/api/auth/login', json={'login': 'missing_lab8', 'password': 'WrongPassword123'}, timeout=5), 401)


def test_support_roundtrip(app):
    base, _, admin = app
    guest = requests.Session()
    created = check('guest support create', guest.post(base + '/api/support/thread', json={'name': 'Лабораторный гость', 'subject': 'Документы', 'message': 'Помогите оформить справку'}, timeout=5), 201)
    thread_id = created['thread']['id']
    check('admin replies to guest', admin.post(base + '/api/admin/support/' + thread_id + '/messages', json={'message': 'Напишите номер бронирования'}, timeout=5), 201)
    result = check('guest receives reply', guest.get(base + '/api/support/thread', timeout=5), 200)
    assert result['messages'][-1]['senderRole'] == 'admin'
    check('other visitor cannot read', requests.get(base + '/api/support/threads/' + thread_id, timeout=5), 404)


def test_csrf(app):
    check('cross-origin POST', app[1].post(app[0] + '/api/bookings', json={}, headers={'Origin': 'https://untrusted.invalid'}, timeout=5), 403)


def test_server_source_not_public(app):
    check('server source hidden', requests.get(app[0] + '/infrastructure/sql-client.js', timeout=5), 404)
