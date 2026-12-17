"""Voice catalog merging, pagination, validation, and cloning client."""

import unittest
from unittest.mock import patch

import httpx

from app.config import VOICES
from app.schemas import VoiceListResponse
from app.voices import (
    VoiceError,
    _create_client,
    create_voice,
    list_available_voices,
)


def mock_client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def patch_client(handler):
    return patch(
        "app.voices._create_client",
        side_effect=lambda: mock_client(handler),
    )


class VoiceListTests(unittest.IsolatedAsyncioTestCase):
    def test_client_falls_back_when_proxy_environment_is_invalid(self):
        direct_client = object()
        with patch(
            "app.voices.httpx.AsyncClient",
            side_effect=[httpx.InvalidURL("bad no_proxy"), direct_client],
        ) as ctor:
            client = _create_client()
        self.assertIs(client, direct_client)
        self.assertEqual(ctor.call_count, 2)
        self.assertIs(ctor.call_args_list[1].kwargs["trust_env"], False)

    async def test_requires_api_key(self):
        with patch("app.voices.get_api_key", return_value=""):
            result = await list_available_voices()
        self.assertEqual(
            [voice.id for voice in result.voices], list(VOICES.values())
        )
        self.assertIsNotNone(result.warning)
        self.assertIn("MOSS_API_KEY", result.warning or "")

    async def test_merges_builtins_with_remote_custom_voices(self):
        requests = []

        def handler(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            self.assertEqual(request.method, "GET")
            self.assertEqual(str(request.url).split("?")[0], "https://api.mosi.cn/v1/audio/voices")
            self.assertEqual(request.headers["authorization"], "Bearer test-key")
            return httpx.Response(
                200,
                json={
                    "object": "list",
                    "data": [
                        {
                            "id": VOICES["nuannuan"],
                            "name": "remote-nuannuan",
                            "created_at": 1,
                        },
                        {
                            "id": "custom-voice-1",
                            "name": "小鹿",
                            "created_at": 1710000000,
                        },
                        {"id": "custom-voice-2", "name": ""},
                        {"name": "missing-id"},
                    ],
                    "has_more": False,
                },
            )

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(handler),
        ):
            result = await list_available_voices()

        self.assertIsInstance(result, VoiceListResponse)
        self.assertIsNone(result.warning)
        self.assertEqual(len(requests), 1)
        self.assertEqual(
            [voice.id for voice in result.voices],
            [VOICES["nuannuan"], VOICES["mumu"], "custom-voice-1", "custom-voice-2"],
        )
        builtin = result.voices[0]
        self.assertTrue(builtin.is_builtin)
        self.assertEqual(builtin.name, "暖暖")
        custom = result.voices[2]
        self.assertFalse(custom.is_builtin)
        self.assertEqual(custom.name, "小鹿")
        self.assertEqual(custom.description, "自定义音色")
        self.assertEqual(custom.created_at, 1710000000)
        self.assertEqual(result.voices[3].name, "自定义音色 custom-v")

    async def test_requests_newest_page_with_max_page_size(self):
        calls = []

        def handler(request: httpx.Request) -> httpx.Response:
            calls.append(dict(request.url.params))
            return httpx.Response(
                200,
                json={
                    "data": [{"id": "voice-1", "name": "One"}],
                    "has_more": True,
                    "next_cursor": "cursor-2",
                },
            )

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(handler),
        ):
            result = await list_available_voices()

        self.assertEqual(calls, [{"limit": "150"}])
        self.assertEqual(
            [voice.id for voice in result.voices][-1:], ["voice-1"]
        )

    async def test_upstream_failure_falls_back_to_builtins(self):
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(401, json={"error": {"message": "bad key"}})

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(handler),
        ):
            result = await list_available_voices()

        self.assertEqual(
            [voice.id for voice in result.voices], list(VOICES.values())
        )
        self.assertIn("鉴权失败", result.warning or "")

    async def test_network_failure_falls_back_to_builtins(self):
        def handler(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("offline", request=request)

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(handler),
        ):
            result = await list_available_voices()

        self.assertEqual(len(result.voices), 2)
        self.assertIn("无法连接", result.warning or "")


class CreateVoiceTests(unittest.IsolatedAsyncioTestCase):
    async def test_registers_voice_with_multipart_upload(self):
        requests = []

        def handler(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            self.assertEqual(request.method, "POST")
            self.assertEqual(str(request.url), "https://api.mosi.cn/v1/audio/voices")
            self.assertEqual(request.headers["authorization"], "Bearer test-key")
            self.assertIn("multipart/form-data", request.headers["content-type"])
            self.assertIn(b"sample-bytes", request.content)
            self.assertIn("我的音色".encode(), request.content)
            return httpx.Response(
                200,
                json={
                    "id": "new-voice-id",
                    "object": "audio.voice",
                    "name": "我的音色",
                    "created_at": 1710000001,
                },
            )

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(handler),
        ):
            voice = await create_voice(
                b"sample-bytes", "sample.wav", "audio/wav", " 我的音色 "
            )

        self.assertEqual(len(requests), 1)
        self.assertEqual(voice.id, "new-voice-id")
        self.assertEqual(voice.name, "我的音色")
        self.assertFalse(voice.is_builtin)
        self.assertEqual(voice.created_at, 1710000001)

    async def test_validation_errors_do_not_call_upstream(self):
        cases = [
            ("missing-key", ""),
            ("bad-ext", "sample.ogg"),
            ("empty", "sample.wav"),
            ("long-name", "sample.wav"),
        ]
        for name, filename in cases:
            with self.subTest(case=name):
                kwargs = {"name": "音色"}
                data = b"data"
                if name == "empty":
                    data = b""
                elif name == "long-name":
                    kwargs["name"] = "x" * 65
                with (
                    patch(
                        "app.voices.get_api_key",
                        return_value="" if name == "missing-key" else "test-key",
                    ),
                    patch("app.voices._create_client") as client,
                ):
                    with self.assertRaises(VoiceError) as ctx:
                        await create_voice(data, filename, "audio/wav", **kwargs)
                    client.assert_not_called()
                expected_status = 503 if name == "missing-key" else 400
                self.assertEqual(ctx.exception.status_code, expected_status)

    async def test_rejects_oversized_audio(self):
        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch("app.voices.VOICE_SAMPLE_MAX_BYTES", 4),
            patch("app.voices._create_client") as client,
        ):
            with self.assertRaises(VoiceError) as ctx:
                await create_voice(b"12345", "sample.wav", "audio/wav")
        self.assertEqual(ctx.exception.status_code, 413)
        client.assert_not_called()

    async def test_maps_upstream_errors(self):
        cases = [
            (400, {"error": {"message": "audio too long"}}, 400, "时长"),
            (401, {}, 502, "鉴权失败"),
            (402, {}, 502, "余额不足"),
            (429, {}, 429, "限流"),
            (500, {}, 502, "HTTP 500"),
        ]
        for upstream_status, body, expected_status, expected_text in cases:
            with self.subTest(status=upstream_status):
                def handler(request: httpx.Request) -> httpx.Response:
                    return httpx.Response(upstream_status, json=body)

                with (
                    patch("app.voices.get_api_key", return_value="test-key"),
                    patch_client(handler),
                ):
                    with self.assertRaises(VoiceError) as ctx:
                        await create_voice(b"data", "sample.wav", "audio/wav")
                self.assertEqual(ctx.exception.status_code, expected_status)
                self.assertIn(expected_text, str(ctx.exception))

    async def test_network_error_and_malformed_response(self):
        def offline(request: httpx.Request) -> httpx.Response:
            raise httpx.ReadTimeout("timed out", request=request)

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(offline),
        ):
            with self.assertRaises(VoiceError) as ctx:
                await create_voice(b"data", "sample.wav", "audio/wav")
        self.assertEqual(ctx.exception.status_code, 502)
        self.assertIn("无法连接", str(ctx.exception))

        def malformed(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"object": "audio.voice"})

        with (
            patch("app.voices.get_api_key", return_value="test-key"),
            patch_client(malformed),
        ):
            with self.assertRaises(VoiceError) as ctx:
                await create_voice(b"data", "sample.wav", "audio/wav")
        self.assertEqual(ctx.exception.status_code, 502)
        self.assertIn("有效的音色 ID", str(ctx.exception))
