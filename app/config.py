"""Application configuration loaded from the environment and project layout."""

import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

DIST = ROOT / "frontend" / "dist"
MODEL = "moss-live-1.1"
ENDPOINT = f"wss://api.mosi.cn/v1/realtime?model={MODEL}"
MOSS_API_BASE = os.getenv("MOSS_API_BASE", "https://api.mosi.cn/v1").rstrip("/")

VOICES: dict[str, str] = {
    "nuannuan": "6c3152b1-1d4f-4e49-ade3-09f447712fec",
    "mumu": "6cc93520-3207-4f7a-bca9-2d560b9c306b",
}

CONTROLS = frozenset(
    {
        "mic_state",
        "playback.chunk.completed",
        "playback.completed",
        "playback.stopped",
        "session.close",
    }
)

PCM_FRAME_BYTES = 640  # 20 ms of mono PCM16 at 16 kHz

VOICE_SAMPLE_MAX_BYTES = 10 * 1024 * 1024
VOICE_SAMPLE_EXTENSIONS = frozenset({".wav", ".mp3", ".m4a", ".flac"})
VOICE_NAME_MAX_LENGTH = 64
VOICE_LIST_PAGE_SIZE = 150
WS_MAX_SIZE = 65536

CONNECT_TIMEOUT = 10
CONNECT_CLOSE_TIMEOUT = 2
CONNECT_RETRY_DELAYS = (2, 5)
HANDSHAKE_TIMEOUT = 15
CONFIGURATION_TIMEOUT = 10
FINAL_RECEIPT_TIMEOUT = 5


def get_api_key() -> str:
    """Return the server-side MOSS key; environment variables win over .env."""
    return os.getenv("MOSS_API_KEY", "").strip()


def get_auth_key() -> str:
    """Return the shared client access key configured through AUTH_KEY."""
    return os.getenv("AUTH_KEY", "").strip()


def is_configured() -> bool:
    return bool(get_api_key())


def get_port() -> int:
    return int(os.getenv("PORT", "8099"))
