"""CORS configuration tests.

main.py reads CORS_ORIGINS when it is imported, so each test sets the environment and reloads
the module. No cloud calls are made: only OPTIONS preflight requests to /api/health.
"""
import importlib

import pytest
from fastapi.testclient import TestClient

import app.main

DEFAULT_ORIGINS = ["http://localhost:3417", "http://127.0.0.1:3417"]
RANDOM_ORIGIN = "http://random-site.example"


@pytest.fixture(autouse=True)
def restore_main_module(monkeypatch):
    yield
    monkeypatch.undo()
    importlib.reload(app.main)


def load_client(monkeypatch, cors_origins):
    if cors_origins is None:
        monkeypatch.delenv("CORS_ORIGINS", raising=False)
    else:
        monkeypatch.setenv("CORS_ORIGINS", cors_origins)
    importlib.reload(app.main)
    return TestClient(app.main.app)


def preflight(client, origin):
    return client.options(
        "/api/health",
        headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
    )


def assert_allowed(client, origin):
    response = preflight(client, origin)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin
    assert "access-control-allow-credentials" not in response.headers


def assert_rejected(client, origin):
    response = preflight(client, origin)
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_unset_uses_localhost_defaults_and_rejects_random_origin(monkeypatch):
    client = load_client(monkeypatch, None)
    for origin in DEFAULT_ORIGINS:
        assert_allowed(client, origin)
    assert_rejected(client, RANDOM_ORIGIN)


def test_previously_hardcoded_origins_are_no_longer_allowed(monkeypatch):
    client = load_client(monkeypatch, None)
    for origin in ("http://localhost:3000", "http://127.0.0.1:3000"):
        assert_rejected(client, origin)


def test_custom_value_allows_only_that_value(monkeypatch):
    client = load_client(monkeypatch, "http://localhost:4000")
    assert_allowed(client, "http://localhost:4000")
    for origin in DEFAULT_ORIGINS + [RANDOM_ORIGIN]:
        assert_rejected(client, origin)


def test_entries_are_trimmed_and_empty_entries_dropped(monkeypatch):
    client = load_client(monkeypatch, " http://localhost:4000 , ,http://localhost:4001,, ")
    assert_allowed(client, "http://localhost:4000")
    assert_allowed(client, "http://localhost:4001")
    assert_rejected(client, RANDOM_ORIGIN)


def test_wildcard_is_never_allowed(monkeypatch):
    client = load_client(monkeypatch, "*")
    response = preflight(client, RANDOM_ORIGIN)
    assert response.headers.get("access-control-allow-origin") != "*"
    assert_rejected(client, RANDOM_ORIGIN)
    # A wildcard-only value yields no usable origin, so the localhost defaults apply.
    assert_allowed(client, DEFAULT_ORIGINS[0])


def test_wildcard_mixed_with_real_origin_keeps_only_the_real_origin(monkeypatch):
    client = load_client(monkeypatch, "*,http://localhost:4000")
    assert_allowed(client, "http://localhost:4000")
    assert_rejected(client, RANDOM_ORIGIN)


def test_empty_value_falls_back_to_defaults(monkeypatch):
    client = load_client(monkeypatch, "")
    assert_allowed(client, DEFAULT_ORIGINS[0])
    assert_rejected(client, RANDOM_ORIGIN)
