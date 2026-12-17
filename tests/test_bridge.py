"""Browser-to-MOSS bridge: upload validation, relay, final receipt, setup."""

import asyncio
import os
import unittest
from unittest.mock import AsyncMock, patch

from starlette.websockets import WebSocketDisconnect

from app.bridge import relay, run_call, upload
from app.errors import AuthError, CallError


def incoming(**data):
    return {"type": "websocket.receive", **data}


class UploadTests(unittest.IsolatedAsyncioTestCase):
    async def test_rejects_unknown_frames(self):
        for packet in (
            {"bytes": bytes(200)},
            {"text": '{"action":"attach_session"}'},
        ):
            browser, moss = AsyncMock(), AsyncMock()
            browser.receive.return_value = incoming(**packet)
            with self.subTest(packet=packet):
                with self.assertRaises(CallError):
                    await upload(browser, moss)
                moss.send.assert_not_awaited()

    async def test_browser_disconnect_closes_session(self):
        browser, moss = AsyncMock(), AsyncMock()
        browser.receive.return_value = {"type": "websocket.disconnect"}
        await upload(browser, moss)
        moss.send.assert_awaited_once_with('{"action":"session.close"}')


class RelayTests(unittest.IsolatedAsyncioTestCase):
    async def test_audio_and_final_receipt(self):
        browser, moss = AsyncMock(), AsyncMock()
        queue = asyncio.Queue()
        receipt = (
            '{"action":"session.closed","data":{"usage":{"audio_duration_ms":40}}}'
        )
        mic = '{"action":"mic_state","enabled":true}'
        hangup = '{"action":"session.close"}'
        browser.receive.side_effect = [
            incoming(text=mic),
            incoming(bytes=bytes(640)),
            incoming(text=hangup),
        ]

        async def respond(packet):
            if isinstance(packet, bytes):
                await queue.put('{"action":"response.audio.context"}')
                await queue.put(bytes(1920))
            elif packet == hangup:
                await queue.put(receipt)

        moss.send.side_effect = respond
        moss.recv.side_effect = queue.get
        await asyncio.wait_for(relay(browser, moss), timeout=1)
        self.assertEqual(
            [call.args[0] for call in moss.send.await_args_list],
            [mic, bytes(640), hangup],
        )
        browser.send_bytes.assert_awaited_once_with(bytes(1920))
        browser.send_text.assert_awaited_with(receipt)


class RunCallTests(unittest.IsolatedAsyncioTestCase):
    async def test_requires_server_api_key(self):
        browser = AsyncMock()
        browser.receive_json.return_value = {"auth_key": "test-auth"}
        with (
            patch.dict(os.environ, {"AUTH_KEY": "test-auth"}),
            patch("app.bridge.get_api_key", return_value=""),
        ):
            with self.assertRaisesRegex(CallError, "MOSS_API_KEY"):
                await run_call(browser)

    async def test_requires_valid_auth_before_other_checks(self):
        for auth_key in (None, "", "wrong-key"):
            browser = AsyncMock()
            browser.receive_json.return_value = {"auth_key": auth_key}
            with self.subTest(auth_key=auth_key):
                with (
                    patch.dict(os.environ, {"AUTH_KEY": "test-auth"}),
                    patch("app.bridge.get_api_key") as get_api_key,
                ):
                    with self.assertRaises(AuthError):
                        await run_call(browser)
                    get_api_key.assert_not_called()

    async def test_requires_server_auth_key_configuration(self):
        browser = AsyncMock()
        browser.receive_json.return_value = {"auth_key": "anything"}
        with (
            patch.dict(os.environ, {"AUTH_KEY": ""}),
            patch("app.bridge.get_api_key") as get_api_key,
        ):
            with self.assertRaisesRegex(AuthError, "AUTH_KEY"):
                await run_call(browser)
            get_api_key.assert_not_called()

    async def test_rejects_non_object_options(self):
        browser = AsyncMock()
        browser.receive_json.return_value = []
        with patch("app.bridge.get_api_key", return_value="test-key"):
            with self.assertRaises(CallError):
                await run_call(browser)

    async def test_configures_before_sending_ready(self):
        browser = AsyncMock()
        browser.receive_json.return_value = {
            "voice": "mumu",
            "auth_key": "test-auth",
        }
        moss = AsyncMock()
        moss.__aenter__.return_value = moss
        moss.__aexit__.return_value = False
        events = []

        async def fake_configure(connection, voice, session):
            events.append(("configure", connection, voice, session))

        async def fake_relay(browser_socket, connection):
            events.append(("relay", browser_socket, connection))

        async def fake_open(browser_socket, key):
            events.append(("open", browser_socket, key))
            return moss

        async def fake_send_json(payload):
            events.append(("ready", payload))

        browser.send_json.side_effect = fake_send_json
        with (
            patch.dict(os.environ, {"AUTH_KEY": "test-auth"}),
            patch("app.bridge.get_api_key", return_value="test-key"),
            patch("app.bridge.open_connection", side_effect=fake_open),
            patch("app.bridge.configure", side_effect=fake_configure),
            patch("app.bridge.relay", side_effect=fake_relay),
        ):
            await run_call(browser)
        self.assertEqual([event[0] for event in events], ["open", "configure", "ready", "relay"])
        self.assertEqual(events[2][1], {"action": "ready"})
