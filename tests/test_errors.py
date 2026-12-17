"""Browser-safe error translation."""

import unittest

from starlette.websockets import WebSocketDisconnect
from websockets.datastructures import Headers
from websockets.exceptions import InvalidStatus
from websockets.http11 import Response

from app.errors import CallError, describe_error


class ErrorTranslationTests(unittest.TestCase):
    def test_call_error_message_is_preserved(self):
        self.assertEqual(describe_error(CallError("请检查设置")), "请检查设置")

    def test_http_statuses_map_to_specific_messages(self):
        cases = {
            401: "MOSS 鉴权失败，请检查服务端 API Key。",
            402: "MOSS 账户余额不足，请检查可用额度。",
            403: "无权使用 MOSS-Live，请检查密钥和模型权限。",
            429: "MOSS 暂时限流（429），请结束其他通话或稍后重试。",
            500: "MOSS 连接失败（HTTP 500），请稍后重试。",
        }
        for status, expected in cases.items():
            error = InvalidStatus(Response(status, "error", Headers()))
            with self.subTest(status=status):
                self.assertEqual(describe_error(error), expected)

    def test_common_failures(self):
        self.assertEqual(
            describe_error(TimeoutError()),
            "连接 MOSS 超时，请检查网络后重试。",
        )
        self.assertEqual(
            describe_error(ValueError("bad json")),
            "通话消息格式异常，请重新连接。",
        )
        self.assertEqual(
            describe_error(OSError("network")),
            "与 MOSS 的连接中断，请检查网络后重试。",
        )

    def test_unexpected_errors_are_not_masked(self):
        self.assertIsNone(describe_error(RuntimeError("bug")))
        self.assertIsNone(describe_error(WebSocketDisconnect()))
