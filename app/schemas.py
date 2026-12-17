"""Pydantic models shared by the API layer and session configuration."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class SessionOptions(BaseModel):
    """Browser-supplied options for one MOSS-Live session."""

    model_config = ConfigDict(extra="ignore", strict=True)

    voice: Literal["nuannuan", "mumu"] = "nuannuan"
    language: Literal["auto", "zh", "en", "ja", "ko"] = "zh"
    preset: Literal["normal", "eager", "cautious"] = "normal"
    instructions: str = Field(default="", max_length=2000)


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "moss-live"
    model: str
    configured: bool
