"""Bidirectional audio/control relay between the browser and MOSS-Live."""

import asyncio
import json
from contextlib import suppress

from starlette.websockets import WebSocket, WebSocketDisconnect
from websockets.asyncio.client import ClientConnection
from websockets.exceptions import WebSocketException

from app.config import (
    CONTROLS,
    CONFIGURATION_TIMEOUT,
    FINAL_RECEIPT_TIMEOUT,
    HANDSHAKE_TIMEOUT,
    PCM_FRAME_BYTES,
    get_api_key,
)
from app.auth import require_auth_key
from app.errors import CallError
from app.moss import configure, open_connection
from app.session import build_configuration


async def upload(browser: WebSocket, moss: ClientConnection) -> None:
    """Forward microphone PCM frames and whitelisted control events to MOSS."""
    while True:
        message = await browser.receive()
        if message["type"] == "websocket.disconnect":
            # The tab went away without a chance to hang up.
            await moss.send('{"action":"session.close"}')
            return
        pcm = message.get("bytes")
        if pcm is not None:
            if len(pcm) != PCM_FRAME_BYTES:
                raise CallError("麦克风音频格式不正确。")
            await moss.send(pcm)
            continue

        event = json.loads(message["text"])
        if not isinstance(event, dict) or event.get("action") not in CONTROLS:
            raise CallError("不支持的通话指令。")
        await moss.send(message["text"])
        if event["action"] == "session.close":
            return


async def download(browser: WebSocket, moss: ClientConnection) -> None:
    """Forward MOSS audio frames and server events to the browser."""
    while True:
        packet = await moss.recv()
        if isinstance(packet, bytes):
            await browser.send_bytes(packet)
            continue
        event = json.loads(packet)
        if event["action"] == "error":
            raise CallError("MOSS 返回了会话错误，请重新连接。")
        await browser.send_text(packet)
        if event["action"] == "session.closed":
            return


async def relay(browser: WebSocket, moss: ClientConnection) -> None:
    """Run upload/download tasks until either side finishes."""
    sender = asyncio.create_task(upload(browser, moss))
    receiver = asyncio.create_task(download(browser, moss))
    try:
        done, _ = await asyncio.wait(
            (sender, receiver),
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in done:
            task.result()
        if receiver not in done:
            # The mic has stopped. Allow a short grace period for the final
            # usage receipt before cancelling the receiver.
            with suppress(TimeoutError, WebSocketException):
                await asyncio.wait_for(receiver, timeout=FINAL_RECEIPT_TIMEOUT)
    finally:
        sender.cancel()
        receiver.cancel()
        await asyncio.gather(sender, receiver, return_exceptions=True)


async def run_call(browser: WebSocket) -> None:
    """Complete the browser-to-MOSS call setup, then relay the session."""
    options = await asyncio.wait_for(
        browser.receive_json(),
        timeout=CONFIGURATION_TIMEOUT,
    )
    if not isinstance(options, dict):
        raise CallError("对话设置无效。")
    auth_key = options.get("auth_key")
    require_auth_key(auth_key if isinstance(auth_key, str) else None)
    key = get_api_key()
    if not key:
        raise CallError("服务端未配置 MOSS_API_KEY，请配置 .env 后重启。")
    voice, session = build_configuration(options)
    moss = await open_connection(browser, key)
    async with moss:
        async with asyncio.timeout(HANDSHAKE_TIMEOUT):
            await configure(moss, voice, session)
        await browser.send_json({"action": "ready"})
        await relay(browser, moss)
