"""AUTH_KEY verification helpers, HTTP endpoints, and WebSocket rejection."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.api import websocket as websocket_api
from app.auth import require_auth_key, verify_auth_key
from app.errors import AuthError
from app.main import create_app


class AuthHelperTests(unittest.TestCase):
    def test_verify_requires_matching_configured_key(self):
        with patch.dict(os.environ, {"AUTH_KEY": "secret-key"}):
            self.assertTrue(verify_auth_key("secret-key"))
            self.assertTrue(verify_auth_key("  secret-key  "))
            self.assertFalse(verify_auth_key("wrong-key"))
            self.assertFalse(verify_auth_key(""))
            self.assertFalse(verify_auth_key(None))

    def test_require_auth_key_raises_safe_errors(self):
        with patch.dict(os.environ, {"AUTH_KEY": ""}):
            with self.assertRaisesRegex(AuthError, "AUTH_KEY"):
                require_auth_key("anything")
        with patch.dict(os.environ, {"AUTH_KEY": "secret-key"}):
            with self.assertRaisesRegex(AuthError, "无效"):
                require_auth_key("wrong-key")
            require_auth_key("secret-key")


class AuthApiTests(unittest.TestCase):
    def make_app(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        return create_app(dist=Path(tmp.name) / "missing")

    def test_verify_success_and_failure(self):
        app = self.make_app()
        with patch.dict(os.environ, {"AUTH_KEY": "secret-key"}):
            with TestClient(app) as client:
                ok = client.post("/api/auth/verify", json={"auth_key": "secret-key"})
                bad = client.post("/api/auth/verify", json={"auth_key": "wrong"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json(), {"ok": True})
        self.assertEqual(bad.status_code, 401)
        self.assertIn("无效", bad.json()["detail"])

    def test_verify_rejects_when_auth_key_not_configured(self):
        app = self.make_app()
        with patch.dict(os.environ, {"AUTH_KEY": ""}):
            with TestClient(app) as client:
                response = client.post(
                    "/api/auth/verify",
                    json={"auth_key": "secret-key"},
                )
                health = client.get("/api/health")
        self.assertEqual(response.status_code, 503)
        self.assertIn("AUTH_KEY", response.json()["detail"])
        self.assertEqual(health.status_code, 200)

    def test_protected_endpoints_require_header(self):
        app = self.make_app()
        with patch.dict(os.environ, {"AUTH_KEY": "secret-key"}):
            with TestClient(app) as client:
                missing = client.get("/api/voices")
                wrong = client.get(
                    "/api/voices",
                    headers={"X-Auth-Key": "wrong"},
                )
                upload_missing = client.post("/api/voices")
        self.assertEqual(missing.status_code, 401)
        self.assertEqual(wrong.status_code, 401)
        self.assertEqual(upload_missing.status_code, 401)

    def test_protected_endpoints_reject_when_unconfigured(self):
        app = self.make_app()
        with patch.dict(os.environ, {"AUTH_KEY": ""}):
            with TestClient(app) as client:
                response = client.get(
                    "/api/voices",
                    headers={"X-Auth-Key": "secret-key"},
                )
        self.assertEqual(response.status_code, 503)


class WebSocketAuthTests(unittest.IsolatedAsyncioTestCase):
    async def test_auth_error_is_sent_and_closed(self):
        browser = AsyncMock()
        browser.headers = {
            "host": "localhost:8000",
            "origin": "http://localhost:8000",
        }
        with patch(
            "app.api.websocket.run_call",
            AsyncMock(side_effect=AuthError("访问密钥无效，请重新输入。")),
        ):
            await websocket_api.websocket_endpoint(browser)
        browser.accept.assert_awaited_once()
        browser.send_json.assert_awaited_once_with(
            {
                "action": "auth_error",
                "message": "访问密钥无效，请重新输入。",
            }
        )
        browser.close.assert_awaited_once()
