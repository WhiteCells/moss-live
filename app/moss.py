"""MOSS-Live WebSocket client protocol: handshake and connection setup."""

import asyncio
import json

from starlette.websockets import WebSocket
from websockets.asyncio.client import ClientConnection, connect
from websockets.exceptions import InvalidStatus

from app.config import (
    CONNECT_CLOSE_TIMEOUT,
    CONNECT_RETRY_DELAYS,
    CONNECT_TIMEOUT,
    ENDPOINT,
)
from app.errors import CallError


async def configure(
    moss: ClientConnection,
    voice: str,
    session: dict,
) -> None:
    """Apply session settings and wait for each acknowledgement in order."""
    steps = [
        ({"action": "attach_session", "session_id": None}, "session_attached"),
        ({"action": "change_voice", "voice_name": voice}, "voice_changed"),
        ({"action": "session.update", "session": session}, "session.updated"),
    ]
    for request, expected in steps:
        await moss.send(json.dumps(request))
        while True:
            event = json.loads(await moss.recv())
            action = event.get("action")
            data = event.get("data") or {}
            if action in ("error", "session.closed") or data.get("error"):
                raise CallError(
                    f"MOSS 未能完成 {request['action']}，请检查账户和对话设置。"
                )
            if action == expected:
                break


async def open_connection(browser: WebSocket, key: str) -> ClientConnection:
    """Connect to MOSS, retrying only a 429-rejected handshake.

    An attached session is never replayed. While waiting to retry, the browser
    is notified and watched for cancellation or early audio.
    """
    backoffs = iter(CONNECT_RETRY_DELAYS)
    while True:
        try:
            return await connect(
                ENDPOINT,
                additional_headers={"Authorization": f"Bearer {key}"},
                compression=None,
                open_timeout=CONNECT_TIMEOUT,
                close_timeout=CONNECT_CLOSE_TIMEOUT,
            )
        except InvalidStatus as exc:
            backoff = next(backoffs, None)
            if exc.response.status_code != 429 or backoff is None:
                raise
            retry_after = exc.response.headers.get("Retry-After")
            if retry_after and (
                not retry_after.isdecimal() or int(retry_after) > 8
            ):
                raise
            delay = max(backoff, int(retry_after or 0))
            await browser.send_json({"action": "retrying", "delay": delay})
            try:
                await asyncio.wait_for(browser.receive_text(), timeout=delay)
            except TimeoutError:
                continue
            raise CallError("请等连接就绪后再发送音频。")
