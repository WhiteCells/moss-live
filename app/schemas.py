"""Pydantic models shared by the API layer and session configuration."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SessionOptions(BaseModel):
    """Browser-supplied options for one MOSS-Live session.

    ``voice`` accepts the built-in aliases (``nuannuan`` / ``mumu``), a
    built-in voice ID, or any custom ``voice_id`` from the account's voice
    library. MOSS validates custom IDs during ``change_voice``.
    """

    model_config = ConfigDict(extra="ignore", strict=True)

    voice: str = Field(
        default="nuannuan",
        min_length=1,
        max_length=128,
        pattern=r"^[A-Za-z0-9_-]+$",
    )
    language: Literal["auto", "zh", "en", "ja", "ko"] = "zh"
    preset: Literal["normal", "eager", "cautious"] = "normal"
    instructions: str = Field(default="", max_length=2000)


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "moss-live"
    model: str
    configured: bool


class AuthVerifyRequest(BaseModel):
    auth_key: str = Field(max_length=512)


class AuthVerifyResponse(BaseModel):
    ok: Literal[True] = True


class VoiceInfo(BaseModel):
    id: str
    name: str
    description: str = ""
    is_builtin: bool = False
    created_at: int | None = None


class VoiceListResponse(BaseModel):
    voices: list[VoiceInfo]
    warning: str | None = None
