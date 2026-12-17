"""MOSS client protocol: handshake ordering, failures, and handshake retry."""

import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch

from starlette.websockets import WebSocketDisconnect
from websockets.datastructures import Headers
from websockets.exceptions import InvalidStatus
from websockets.http11 import Response

from app.errors import CallError
from app.moss import configure, open_connection
from app.session import build_configuration


def limited():
    return InvalidStatus(Response(429, "Too Many Requests", Headers()))


class ConfigureTests(unittest.IsolatedAsyncioTestCase):
    async def test_configure_before_streaming(self):
        moss = AsyncMock()
        moss.recv.side_effect = [
            '{"action":"session_attached","data":{"session_id":"abc"}}',
            '{"action":"voice_changed"}',
            '{"action":"session.updated","data":{"error":""}}',
        ]
        await configure(moss, *build_configuration({}))
        requests = [json.loads(call.args[0]) for call in moss.send.await_args_list]
        self.assertEqual(
            [request["action"] for request in requests],
            ["attach_session", "change_voice", "session.update"],
        )
        self.assertEqual(requests[-1]["session"]["reply_language"], "zh")

    async def test_failed_configuration(self):
        moss = AsyncMock()
        moss.recv.return_value = (
            '{"action":"error","data":{"error":{"code":"invalid_request"}}}'
        )
        with self.assertRaises(CallError):
            await configure(moss, *build_configuration({}))
        self.assertEqual(moss.send.await_count, 1)


class OpenConnectionTests(unittest.IsolatedAsyncioTestCase):
    async def test_returns_connected_client(self):
        connection = AsyncMock()
        browser = AsyncMock()
        with patch("app.moss.connect", AsyncMock(return_value=connection)) as connect:
            result = await open_connection(browser, "secret-key")
        self.assertIs(result, connection)
        connect.assert_awaited_once()
        self.assertEqual(
            connect.await_args.kwargs["additional_headers"],
            {"Authorization": "Bearer secret-key"},
        )

    async def test_rate_limit_and_cancellation(self):
        browser = AsyncMock()
        browser.receive_text.side_effect = [TimeoutError, WebSocketDisconnect()]
        with patch("app.moss.connect", AsyncMock(side_effect=limited())) as connect:
            with self.assertRaises(WebSocketDisconnect):
                await open_connection(browser, "test")
            self.assertEqual(connect.await_count, 2)
            self.assertEqual(
                [call.args[0]["delay"] for call in browser.send_json.await_args_list],
                [2, 5],
            )

    async def test_non_429_status_is_not_retried(self):
        forbidden = InvalidStatus(Response(403, "Forbidden", Headers()))
        browser = AsyncMock()
        with patch("app.moss.connect", AsyncMock(side_effect=forbidden)) as connect:
            with self.assertRaises(InvalidStatus):
                await open_connection(browser, "test")
            self.assertEqual(connect.await_count, 1)

    async def test_message_before_ready_is_rejected(self):
        browser = AsyncMock()
        browser.send_json = AsyncMock()
        browser.receive_text.side_effect = [None, None]
        with patch("app.moss.connect", AsyncMock(side_effect=limited())):
            with self.assertRaises(CallError):
                await asyncio.wait_for(open_connection(browser, "test"), timeout=1)
