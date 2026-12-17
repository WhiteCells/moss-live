"""API layer: health endpoint, frontend hosting, and WebSocket guard."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import main
from app.api import websocket as websocket_api
from app.schemas import VoiceInfo, VoiceListResponse
from app.api.frontend import safe_dist_file
from app.errors import CallError
from app.main import app as default_app, create_app
from app.voices import VoiceError


class HealthTests(unittest.TestCase):
    def test_health_reports_key_configuration(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            with patch.dict(os.environ, {"MOSS_API_KEY": "test-key"}):
                with TestClient(app) as client:
                    response = client.get("/api/health")
            self.assertEqual(response.status_code, 200)
            payload = response.json()
            self.assertEqual(payload["status"], "ok")
            self.assertEqual(payload["service"], "moss-live")
            self.assertEqual(payload["model"], "moss-live-1.1")
            self.assertIs(payload["configured"], True)
            with patch.dict(os.environ, {"MOSS_API_KEY": ""}):
                with TestClient(app) as client:
                    self.assertIs(client.get("/api/health").json()["configured"], False)

    def test_unknown_api_route_returns_404(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            with TestClient(app) as client:
                self.assertEqual(client.get("/api/does-not-exist").status_code, 404)

    def test_main_module_still_exports_app(self):
        self.assertIs(main.app, default_app)


class FrontendHostingTests(unittest.TestCase):
    def make_dist(self, root: Path) -> Path:
        (root / "assets").mkdir(parents=True)
        (root / "index.html").write_text(
            '<div id="root"></div><script src="/assets/app.js"></script>',
            encoding="utf-8",
        )
        (root / "assets" / "app.js").write_text("console.log('ok')", encoding="utf-8")
        return root

    def test_serves_index_assets_and_spa_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=self.make_dist(Path(tmp)))
            with TestClient(app) as client:
                page = client.get("/")
                self.assertEqual(page.status_code, 200)
                self.assertIn("text/html", page.headers["content-type"])
                self.assertIn('<div id="root">', page.text)

                asset = client.get("/assets/app.js")
                self.assertEqual(asset.status_code, 200)
                self.assertIn("javascript", asset.headers["content-type"])
                self.assertIn("console.log", asset.text)

                fallback = client.get("/some/client/route")
                self.assertEqual(fallback.status_code, 200)
                self.assertIn('<div id="root">', fallback.text)

                self.assertEqual(client.get("/assets/missing.js").status_code, 404)
                self.assertEqual(client.get("/api/nope").status_code, 404)

    def test_build_hint_when_frontend_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            with TestClient(app) as client:
                page = client.get("/")
                self.assertEqual(page.status_code, 200)
                self.assertIn("前端尚未构建", page.text)
                self.assertEqual(client.get("/assets/app.js").status_code, 404)

    def test_safe_dist_file_blocks_path_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp) / "dist"
            base.mkdir()
            (base / "index.html").write_text("ok", encoding="utf-8")
            outside = Path(tmp) / "secret.txt"
            outside.write_text("secret", encoding="utf-8")
            self.assertEqual(safe_dist_file(base.resolve(), "index.html"), (base / "index.html").resolve())
            self.assertIsNone(safe_dist_file(base.resolve(), "../secret.txt"))
            self.assertIsNone(safe_dist_file(base.resolve(), "missing.html"))


class WebSocketApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_foreign_origin_closes_without_accept(self):
        browser = AsyncMock()
        browser.headers = {"host": "localhost:8000", "origin": "https://other.example"}
        await websocket_api.websocket_endpoint(browser)
        browser.close.assert_awaited_once()
        browser.accept.assert_not_awaited()

    async def test_same_origin_accepts_and_runs_call(self):
        browser = AsyncMock()
        browser.headers = {"host": "localhost:8000", "origin": "http://localhost:8000"}
        with patch("app.api.websocket.run_call", AsyncMock()) as run:
            await websocket_api.websocket_endpoint(browser)
        browser.accept.assert_awaited_once()
        run.assert_awaited_once_with(browser)
        browser.close.assert_awaited_once()

    async def test_call_error_is_sent_to_browser(self):
        browser = AsyncMock()
        browser.headers = {"host": "localhost:8000", "origin": "http://localhost:8000"}
        with patch(
            "app.api.websocket.run_call",
            AsyncMock(side_effect=CallError("测试错误")),
        ):
            await websocket_api.websocket_endpoint(browser)
        browser.send_json.assert_awaited_once_with(
            {"action": "error", "message": "测试错误"}
        )
        browser.close.assert_awaited_once()

    async def test_browser_disconnect_returns_quietly(self):
        browser = AsyncMock()
        browser.headers = {"host": "localhost:8000", "origin": "http://localhost:8000"}
        with patch(
            "app.api.websocket.run_call",
            AsyncMock(side_effect=WebSocketDisconnect()),
        ):
            await websocket_api.websocket_endpoint(browser)
        browser.send_json.assert_not_awaited()


class VoiceApiTests(unittest.TestCase):
    AUTH = {"X-Auth-Key": "test-auth-key"}

    def test_get_voices_returns_catalog(self):
        catalog = VoiceListResponse(
            voices=[
                VoiceInfo(
                    id="custom-1",
                    name="小鹿",
                    description="自定义音色",
                    is_builtin=False,
                )
            ],
            warning="demo warning",
        )
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            with (
                patch.dict(os.environ, {"AUTH_KEY": "test-auth-key"}),
                patch(
                    "app.api.voices.list_available_voices",
                    AsyncMock(return_value=catalog),
                ),
            ):
                with TestClient(app) as client:
                    response = client.get("/api/voices", headers=self.AUTH)
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["warning"], "demo warning")
        self.assertEqual(payload["voices"][0]["name"], "小鹿")

    def test_upload_voice_forwards_file_and_name(self):
        created = VoiceInfo(
            id="new-voice",
            name="我的音色",
            description="自定义音色",
            is_builtin=False,
            created_at=1710000000,
        )
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            service = AsyncMock(return_value=created)
            with (
                patch.dict(os.environ, {"AUTH_KEY": "test-auth-key"}),
                patch("app.api.voices.create_voice", service),
            ):
                with TestClient(app) as client:
                    response = client.post(
                        "/api/voices",
                        files={"audio_sample": ("sample.wav", b"audio-bytes", "audio/wav")},
                        data={"name": "我的音色"},
                        headers=self.AUTH,
                    )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["id"], "new-voice")
        service.assert_awaited_once()
        args = service.await_args.args
        self.assertEqual(args[0], b"audio-bytes")
        self.assertEqual(args[1], "sample.wav")
        self.assertEqual(args[2], "audio/wav")
        self.assertEqual(args[3], "我的音色")

    def test_upload_voice_requires_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            with patch.dict(os.environ, {"AUTH_KEY": "test-auth-key"}):
                with TestClient(app) as client:
                    response = client.post(
                        "/api/voices",
                        data={"name": "x"},
                        headers=self.AUTH,
                    )
        self.assertEqual(response.status_code, 422)

    def test_upload_voice_maps_service_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            app = create_app(dist=Path(tmp) / "missing")
            service = AsyncMock(
                side_effect=VoiceError("仅支持 wav、mp3、m4a、flac 格式的参考音频。", 400)
            )
            with (
                patch.dict(os.environ, {"AUTH_KEY": "test-auth-key"}),
                patch("app.api.voices.create_voice", service),
            ):
                with TestClient(app) as client:
                    response = client.post(
                        "/api/voices",
                        files={"audio_sample": ("sample.ogg", b"data", "audio/ogg")},
                        headers=self.AUTH,
                    )
        self.assertEqual(response.status_code, 400)
        self.assertIn("仅支持", response.json()["detail"])
