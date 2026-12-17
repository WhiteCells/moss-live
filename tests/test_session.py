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

    def test_rejects_invalid_options(self):
        invalid_options = (
            {"voice": "unknown"},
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
