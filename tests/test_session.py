"""Session option validation and MOSS session payload construction."""

import unittest

from app.config import VOICES
from app.errors import CallError
from app.session import build_configuration


class SessionConfigurationTests(unittest.TestCase):
    def test_builds_voice_and_session_from_options(self):
        voice, session = build_configuration(
            {"instructions": "  简短回答。 ", "voice": "mumu"}
        )
        self.assertEqual(voice, VOICES["mumu"])
        self.assertEqual(session["instructions"], "简短回答。")
        self.assertEqual(session["scenario"], {"preset": "normal"})
        self.assertEqual(session["reply_language"], "zh")

    def test_defaults_omit_blank_instructions(self):
        voice, session = build_configuration({})
        self.assertEqual(voice, VOICES["nuannuan"])
        self.assertEqual(
            session,
            {"reply_language": "zh", "scenario": {"preset": "normal"}},
        )
        _, blank = build_configuration({"instructions": "   "})
        self.assertNotIn("instructions", blank)

    def test_ignores_unknown_extra_fields(self):
        _, session = build_configuration({"voice": "mumu", "unexpected": True})
        self.assertEqual(session["reply_language"], "zh")

    def test_accepts_custom_voice_id_verbatim(self):
        custom_id = "0f5b5c8e-6d0a-4d6f-9a36-1a2b3c4d5e6f"
        voice, session = build_configuration({"voice": custom_id})
        self.assertEqual(voice, custom_id)
        self.assertEqual(session["reply_language"], "zh")

    def test_accepts_builtin_voice_id_and_alias(self):
        for value in ("nuannuan", VOICES["nuannuan"]):
            with self.subTest(value=value):
                voice, _ = build_configuration({"voice": value})
                self.assertEqual(voice, VOICES["nuannuan"])

    def test_rejects_invalid_options(self):
        invalid_options = (
            {"voice": ""},
            {"voice": "not a voice id!"},
            {"voice": 123},
            {"language": "zh-CN"},
            {"preset": "fast"},
            {"instructions": None},
            {"instructions": 123},
            {"instructions": "x" * 2001},
            [],
            None,
        )
        for options in invalid_options:
            with self.subTest(options=options):
                with self.assertRaises(CallError):
                    build_configuration(options)  # type: ignore[arg-type]
