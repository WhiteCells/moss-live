"""Build a validated MOSS-Live session configuration from browser options."""

from typing import Any

from pydantic import ValidationError

from app.config import VOICES
from app.errors import CallError
from app.schemas import SessionOptions


def build_configuration(options: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Validate browser options and return ``(voice_id, session_payload)``."""
    try:
        parsed = SessionOptions.model_validate(options)
    except ValidationError as exc:
        raise CallError("请检查对话设置后重试。") from exc

    session: dict[str, Any] = {
        "reply_language": parsed.language,
        "scenario": {"preset": parsed.preset},
    }
    instructions = parsed.instructions.strip()
    if instructions:
        session["instructions"] = instructions
    voice_name = VOICES.get(parsed.voice, parsed.voice)
    return voice_name, session
