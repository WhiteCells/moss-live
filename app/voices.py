"""MOSS voice catalog and custom voice cloning services."""

import mimetypes
from pathlib import Path
from typing import Any

import httpx

from app.config import (
    MOSS_API_BASE,
    VOICE_LIST_PAGE_SIZE,
    VOICE_NAME_MAX_LENGTH,
    VOICE_SAMPLE_EXTENSIONS,
    VOICE_SAMPLE_MAX_BYTES,
    VOICES,
    get_api_key,
)
from app.schemas import VoiceInfo, VoiceListResponse


class VoiceError(Exception):
    """A voice-service error with a browser-safe message and HTTP status."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


BUILTIN_VOICES: tuple[VoiceInfo, ...] = (
    VoiceInfo(
        id=VOICES["nuannuan"],
        name="暖暖",
        description="女声 · 温柔清晰",
        is_builtin=True,
    ),
    VoiceInfo(
        id=VOICES["mumu"],
        name="沐沐",
        description="男声 · 沉稳自然",
        is_builtin=True,
    ),
)


def _create_client() -> httpx.AsyncClient:
    timeout = httpx.Timeout(60.0, connect=10.0)
    try:
        return httpx.AsyncClient(timeout=timeout)
    except httpx.InvalidURL:
        # Some shells export a no_proxy value httpx cannot parse. Fall back
        # to a direct client instead of failing every voice request.
        return httpx.AsyncClient(timeout=timeout, trust_env=False)


def _auth_headers(key: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {key}"}


def _upstream_detail(response: httpx.Response) -> str:
    try:
        payload = response.json()
    except ValueError:
        payload = None
    if isinstance(payload, dict):
        error = payload.get("error")
        candidates: list[Any] = []
        if isinstance(error, dict):
            candidates.extend([error.get("message"), error.get("code")])
        elif isinstance(error, str):
            candidates.append(error)
        candidates.extend([payload.get("message"), payload.get("detail")])
        for candidate in candidates:
            if isinstance(candidate, str) and candidate.strip():
                return " ".join(candidate.split())[:160]
    text = " ".join(response.text.split())[:160]
    return text


def _upstream_error(response: httpx.Response) -> VoiceError:
    status = response.status_code
    detail = _upstream_detail(response)
    if status in (400, 422):
        message = (
            "音色克隆失败：请检查音频格式（wav / mp3 / m4a / flac）、"
            "大小（不超过 10 MB）和参考音频时长（不超过 30 秒）。"
        )
        if detail:
            message = f"{message}（{detail}）"
        return VoiceError(message, 400)
    if status == 413:
        return VoiceError("参考音频不能超过 10 MB。", 413)
    if status in (401, 403):
        return VoiceError("MOSS 鉴权失败，请检查服务端 API Key 和音色权限。", 502)
    if status == 402:
        return VoiceError("MOSS 账户余额不足，请检查可用额度。", 502)
    if status == 429:
        return VoiceError("MOSS 音色服务暂时限流，请稍后重试。", 429)
    return VoiceError(f"MOSS 音色服务返回 HTTP {status}，请稍后重试。", 502)


def _parse_remote_voice(item: Any) -> VoiceInfo | None:
    if not isinstance(item, dict):
        return None
    voice_id = item.get("id")
    if not isinstance(voice_id, str) or not voice_id.strip():
        return None
    voice_id = voice_id.strip()
    raw_name = item.get("name")
    name = (
        raw_name.strip()
        if isinstance(raw_name, str) and raw_name.strip()
        else f"自定义音色 {voice_id[:8]}"
    )
    created = item.get("created_at")
    created_at = (
        created if isinstance(created, int) and not isinstance(created, bool) else None
    )
    return VoiceInfo(
        id=voice_id,
        name=name,
        description="自定义音色",
        is_builtin=False,
        created_at=created_at,
    )


async def _fetch_remote_voices(key: str) -> list[VoiceInfo]:
    url = f"{MOSS_API_BASE}/audio/voices"
    headers = _auth_headers(key)
    params: dict[str, Any] = {"limit": VOICE_LIST_PAGE_SIZE}
    voices: list[VoiceInfo] = []
    try:
        async with _create_client() as client:
            response = await client.get(url, headers=headers, params=params)
            if response.status_code != 200:
                raise _upstream_error(response)
            try:
                payload = response.json()
            except ValueError as exc:
                raise VoiceError("MOSS 音色服务返回了无法解析的数据。") from exc
            data = payload.get("data") if isinstance(payload, dict) else None
            if not isinstance(data, list):
                raise VoiceError("MOSS 音色服务返回了无法解析的数据。")
            for item in data:
                voice = _parse_remote_voice(item)
                if voice is not None:
                    voices.append(voice)
    except httpx.HTTPError as exc:
        raise VoiceError("无法连接 MOSS 音色服务，请稍后重试。") from exc
    return voices


async def list_available_voices() -> VoiceListResponse:
    """Return built-in voices merged with the account's custom voices.

    MOSS returns voices newest first; we request the newest page (max 150) so
    large shared voice libraries do not slow down page loads or flood the
    picker. Cloning a voice adds it locally and it is returned first on reload.
    A missing key or upstream failure still returns the built-in voices, with
    a non-fatal ``warning`` so the call UI remains usable.
    """
    builtin = list(BUILTIN_VOICES)
    key = get_api_key()
    if not key:
        return VoiceListResponse(
            voices=builtin,
            warning="服务端未配置 MOSS_API_KEY，仅显示内置音色。",
        )
    try:
        remote = await _fetch_remote_voices(key)
    except VoiceError as exc:
        return VoiceListResponse(voices=builtin, warning=str(exc))

    merged = list(builtin)
    seen = {voice.id for voice in merged}
    for voice in remote:
        if voice.id in seen:
            continue
        seen.add(voice.id)
        merged.append(voice)
    return VoiceListResponse(voices=merged)


async def create_voice(
    audio_sample: bytes,
    filename: str | None,
    content_type: str | None,
    name: str | None = None,
) -> VoiceInfo:
    """Validate a reference recording and register a custom MOSS voice."""
    key = get_api_key()
    if not key:
        raise VoiceError("服务端未配置 MOSS_API_KEY，请配置 .env 后重启。", 503)

    safe_name = Path(filename or "").name
    extension = Path(safe_name).suffix.lower()
    if extension not in VOICE_SAMPLE_EXTENSIONS:
        raise VoiceError("仅支持 wav、mp3、m4a、flac 格式的参考音频。", 400)
    if not audio_sample:
        raise VoiceError("参考音频文件为空，请重新选择。", 400)
    if len(audio_sample) > VOICE_SAMPLE_MAX_BYTES:
        raise VoiceError("参考音频不能超过 10 MB。", 413)
    normalized_name = (name or "").strip()
    if len(normalized_name) > VOICE_NAME_MAX_LENGTH:
        raise VoiceError(
            f"音色名称不能超过 {VOICE_NAME_MAX_LENGTH} 个字符。",
            400,
        )

    url = f"{MOSS_API_BASE}/audio/voices"
    mime = (
        content_type
        or mimetypes.guess_type(safe_name)[0]
        or "application/octet-stream"
    )
    form = {"name": normalized_name} if normalized_name else None
    try:
        async with _create_client() as client:
            response = await client.post(
                url,
                headers=_auth_headers(key),
                files={"audio_sample": (safe_name, audio_sample, mime)},
                data=form,
            )
    except httpx.HTTPError as exc:
        raise VoiceError("无法连接 MOSS 音色服务，请稍后重试。") from exc

    if not response.is_success:
        raise _upstream_error(response)
    try:
        payload = response.json()
    except ValueError as exc:
        raise VoiceError("MOSS 音色服务返回了无法解析的数据。") from exc
    if not isinstance(payload, dict):
        raise VoiceError("MOSS 音色服务返回了无法解析的数据。")
    voice_id = payload.get("id")
    if not isinstance(voice_id, str) or not voice_id.strip():
        raise VoiceError("MOSS 未返回有效的音色 ID。")
    returned_name = payload.get("name")
    if isinstance(returned_name, str) and returned_name.strip():
        final_name = returned_name.strip()
    elif normalized_name:
        final_name = normalized_name
    else:
        final_name = f"自定义音色 {voice_id[:8]}"
    created = payload.get("created_at")
    created_at = (
        created if isinstance(created, int) and not isinstance(created, bool) else None
    )
    return VoiceInfo(
        id=voice_id.strip(),
        name=final_name,
        description="自定义音色",
        is_builtin=False,
        created_at=created_at,
    )
